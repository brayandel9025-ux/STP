// Motor de cálculo: sondeo eléctrico vertical sobre suelo estratificado horizontal.
// Unidades: resistividad en ohm·m, distancias en m, resistencia en ohm.
// Referencias: Orellana & Mooney (1966), Koefoed (1979) "Geosounding Principles 1",
// IEEE Std 81 (método de Wenner con electrodos enterrados a profundidad b).
const PTCore = (() => {
  // ---------- Bessel J0, J1 por integral de Bessel (trapecio, exacta para integrando periódico) ----------
  function besselJ(n, x) {
    const M = Math.max(64, Math.ceil(Math.abs(x)) + 64);
    let s = 0;
    for (let k = 0; k < M; k++) {
      const t = (k + 0.5) * Math.PI / M; // regla del punto medio en [0, π]
      s += Math.cos(n * t - x * Math.sin(t));
    }
    return s / M;
  }
  // Gauss-Legendre de 10 puntos en [-1, 1]
  const GL_X = [-0.9739065285171717, -0.8650633666889845, -0.6794095682990244, -0.4333953941292472, -0.1488743389816312,
    0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717];
  const GL_W = [0.0666713443086881, 0.1494513491505806, 0.2190863625159820, 0.2692667193099963, 0.2955242247147529,
    0.2955242247147529, 0.2692667193099963, 0.2190863625159820, 0.1494513491505806, 0.0666713443086881];
  const N_INT = 80; // intervalos entre ceros de J0
  // ceros de J0 (Newton: J0' = -J1)
  const zeros = [0];
  for (let k = 1; k <= N_INT; k++) {
    let z = (k - 0.25) * Math.PI;
    for (let it = 0; it < 8; it++) z += besselJ(0, z) / besselJ(1, z);
    zeros.push(z);
  }
  // nodos y pesos·J0 precalculados (en la variable x = λ·r)
  // El primer intervalo [0, z1] se subdivide geométricamente (z1·2^-(k+1), z1·2^-k], k = 0..45,
  // porque el integrando tiene rasgos en x ≪ 1 cuando r ≪ h o cuando el contraste ρ2/ρ1 es alto.
  // El tramo [0, z1·2^-46] (< 1e-13) se omite: el integrando está acotado por |ρN − ρ1|.
  const NODES = [], WJ = [];
  const addInterval = (a, b, xs, ws) => {
    const hw = (b - a) / 2, c = (a + b) / 2;
    for (let i = 0; i < 10; i++) { const x = c + hw * GL_X[i]; xs.push(x); ws.push(hw * GL_W[i] * besselJ(0, x)); }
  };
  {
    const xs = [], ws = [];
    for (let k = 0; k < 46; k++) addInterval(zeros[1] * 2 ** -(k + 1), zeros[1] * 2 ** -k, xs, ws);
    NODES.push(xs); WJ.push(ws);
  }
  for (let k = 1; k < N_INT; k++) {
    const xs = [], ws = [];
    addInterval(zeros[k], zeros[k + 1], xs, ws);
    NODES.push(xs); WJ.push(ws);
  }

  // Transformada de resistividad T1(λ) por recurrencia de Pekeris.
  // rho: [ρ1..ρN] (Ω·m), h: [h1..h(N-1)] (m)
  function kernel(lam, rho, h) {
    let T = rho[rho.length - 1];
    for (let i = rho.length - 2; i >= 0; i--) {
      const t = Math.tanh(lam * h[i]);
      T = (T + rho[i] * t) / (1 + T * t / rho[i]);
    }
    return T;
  }

  // Aceleración épsilon de Wynn sobre la sucesión de sumas parciales
  function wynn(S) {
    const n = S.length;
    let e0 = new Array(n + 1).fill(0), e1 = S.slice();
    let best = S[n - 1];
    for (let k = 1; k < n; k++) {
      const e2 = [];
      for (let j = 0; j < e1.length - 1; j++) {
        const d = e1[j + 1] - e1[j];
        if (d === 0) return e1[j + 1];
        e2.push(e0[j + 1] + 1 / d);
      }
      if (k % 2 === 0 && e2.length) best = e2[e2.length - 1];
      e0 = e1; e1 = e2;
      if (e1.length < 2) break;
    }
    return best;
  }

  // W(r) = 2π·V(r)/I en la superficie para una fuente puntual de corriente (Ω).
  // V = (I/2π)∫ T1(λ) J0(λr) dλ = (I/2π)[ρ1/r + (1/r)∫ (T1(x/r) − ρ1) J0(x) dx]
  function W(r, rho, h) {
    if (!(r > 0)) throw new Error('distancia no positiva: ' + r);
    const rho1 = rho[0];
    const S = [];
    let s = 0;
    for (let k = 0; k < N_INT; k++) {
      const xs = NODES[k], ws = WJ[k];
      let part = 0;
      for (let i = 0; i < xs.length; i++) part += ws[i] * (kernel(xs[i] / r, rho, h) - rho1);
      s += part;
      S.push(s);
      if (k > 6 && Math.abs(part) < 1e-13 * (Math.abs(s) + rho1)) return (rho1 + s) / r; // ya convergió (decaimiento exponencial)
    }
    // Sumas parciales alternantes (r >> h). Se extrapola con épsilon de Wynn y, para no depender de
    // una división casi nula en el algoritmo, se contrasta con promedios repetidos (Euler) de las últimas 40.
    const ew = wynn(S.slice(-21));
    let A = S.slice(-40);
    while (A.length > 1) A = A.slice(1).map((v, j) => (v + A[j]) / 2);
    const ea = A[0];
    const scale = Math.abs(ea) + rho1;
    return (rho1 + (Math.abs(ew - ea) < 1e-7 * scale ? ew : ea)) / r;
  }

  // Serie de imágenes para 2 capas (solución analítica, se usa SOLO para validar)
  function W2image(r, rho1, rho2, h1) {
    const K = (rho2 - rho1) / (rho2 + rho1);
    let s = 1 / r, Kn = 1;
    for (let n = 1; n < 200000; n++) {
      Kn *= K;
      const term = 2 * Kn / Math.sqrt(r * r + (2 * n * h1) ** 2);
      s += term;
      if (Math.abs(Kn) < 1e-15) break;
    }
    return rho1 * s;
  }

  // ---------- Geometría de los arreglos ----------
  // Cada lectura se describe por las 4 distancias AM, AN, BM, BN (m) y el factor geométrico k (m): ρa = k·R
  function geomWenner(a, b) {
    // IEEE Std 81: electrodos a profundidad b. Con b = 0 → k = 2πa
    const k = 4 * Math.PI * a / (1 + 2 * a / Math.sqrt(a * a + 4 * b * b) - a / Math.sqrt(a * a + b * b));
    return { AM: a, AN: 2 * a, BM: 2 * a, BN: a, k, x: a };
  }
  function geomSchlumberger(L, l) {
    // L = AB/2, l = MN/2 ; k = π(L² − l²)/(2l)
    if (!(L > l)) throw new Error('Schlumberger requiere AB/2 > MN/2 (AB/2=' + L + ', MN/2=' + l + ')');
    return { AM: L - l, AN: L + l, BM: L + l, BN: L - l, k: Math.PI * (L * L - l * l) / (2 * l), x: L };
  }
  // Notación chilena n·a: a = MN, distancia electrodo de corriente – potencial más cercano = n·a
  function geomSchlumbergerNA(n, a) { return geomSchlumberger(n * a + a / 2, a / 2); }

  // Resistividad aparente teórica para una geometría y un modelo (Ω·m)
  // ΔV/I = (1/2π)[W(AM) − W(AN) − W(BM) + W(BN)]  ⇒  ρa = k·ΔV/I
  // Nota: la fórmula de Wenner con b > 0 no se modela en profundidad (electrodos se suponen en superficie).
  function rhoApp(g, rho, h) {
    const dv = W(g.AM, rho, h) - W(g.AN, rho, h) - W(g.BM, rho, h) + W(g.BN, rho, h);
    return g.k * dv / (2 * Math.PI);
  }

  // ---------- Ajuste automático (Levenberg–Marquardt en escala logarítmica) ----------
  // p = [ln ρ1..ln ρN, ln h1..ln h(N-1)] ; residuo_i = ln ρa_modelo − ln ρa_medido
  function unpack(p, N) {
    return { rho: p.slice(0, N).map(Math.exp), h: p.slice(N).map(Math.exp) };
  }
  function residuals(p, N, geoms, logObs) {
    const m = unpack(p, N);
    return geoms.map((g, i) => Math.log(rhoApp(g, m.rho, m.h)) - logObs[i]);
  }
  const sumsq = r => r.reduce((s, v) => s + v * v, 0);

  function solve(A, b) { // eliminación gaussiana con pivoteo parcial
    const n = b.length, M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]];
      if (Math.abs(M[c][c]) < 1e-300) throw new Error('sistema singular');
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) {
      let s = M[r][n];
      for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
      x[r] = s / M[r][r];
    }
    return x;
  }

  function lm(p0, N, geoms, logObs, maxIter, lo, hi) {
    let p = p0.slice(), r = residuals(p, N, geoms, logObs), cost = sumsq(r), mu = 1e-2;
    const np = p.length, eps = 1e-5;
    for (let it = 0; it < maxIter; it++) {
      const J = geoms.map(() => new Array(np));
      for (let j = 0; j < np; j++) {
        const pp = p.slice(), pm = p.slice();
        pp[j] += eps; pm[j] -= eps;
        const rp = residuals(pp, N, geoms, logObs), rm = residuals(pm, N, geoms, logObs);
        for (let i = 0; i < geoms.length; i++) J[i][j] = (rp[i] - rm[i]) / (2 * eps);
      }
      const JtJ = [...Array(np)].map((_, a) => [...Array(np)].map((_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
      const Jtr = [...Array(np)].map((_, a) => J.reduce((s, row, i) => s + row[a] * r[i], 0));
      let improved = false;
      for (let tries = 0; tries < 12; tries++) {
        const A = JtJ.map((row, a) => row.map((v, b) => v + (a === b ? mu * (JtJ[a][a] + 1e-12) : 0)));
        const step = solve(A, Jtr.map(v => -v));
        const pn = p.map((v, j) => Math.min(hi[j], Math.max(lo[j], v + Math.max(-2, Math.min(2, step[j]))))); // paso acotado y proyectado a los límites
        const rn = residuals(pn, N, geoms, logObs), cn = sumsq(rn);
        if (cn < cost) {
          const rel = (cost - cn) / cost;
          p = pn; r = rn; cost = cn; mu = Math.max(mu / 3, 1e-9); improved = true;
          if (rel < 1e-10) return { p, cost, iters: it + 1 };
          break;
        }
        mu *= 4;
      }
      if (!improved) return { p, cost, iters: it + 1 };
    }
    return { p, cost, iters: maxIter };
  }

  // Ajuste con múltiples puntos de partida para evitar mínimos locales.
  function fit(geoms, rhoObs, N) {
    if (geoms.length !== rhoObs.length) throw new Error('largo de datos inconsistente');
    if (geoms.length < 2 * N - 1 + 1) throw new Error('Se necesitan al menos ' + (2 * N) + ' mediciones para un modelo de ' + N + ' capas');
    rhoObs.forEach(v => { if (!(v > 0)) throw new Error('resistividad aparente no positiva: ' + v); });
    const order = geoms.map((g, i) => i).sort((a, b) => geoms[a].x - geoms[b].x);
    const xs = order.map(i => geoms[i].x), ys = order.map(i => rhoObs[i]);
    const logObs = rhoObs.map(Math.log);
    const xmin = xs[0], xmax = xs[xs.length - 1];
    const rFirst = ys[0], rLast = ys[ys.length - 1];
    const ext = Math.max(...ys), mn = Math.min(...ys);
    const starts = [];
    const hGrid = [0.3, 0.7, 1.5, 3].map(f => f * Math.sqrt(xmin * xmax)).concat([xmin * 0.7, xmin * 2, xmax * 0.3]);
    if (N === 2) {
      for (const h1 of hGrid) for (const r2 of [rLast, rLast * 0.5, rLast * 2]) starts.push([rFirst, r2, h1]);
    } else if (N === 3) {
      const mids = [ext, mn, Math.sqrt(rFirst * rLast), ext * 2, mn / 2];
      for (const r2 of mids) for (const h1 of [xmin * 0.7, xmin * 2, Math.sqrt(xmin * xmax) * 0.5])
        for (const h2f of [1, 4, 15]) starts.push([rFirst, r2, rLast, h1, h1 * h2f]);
    } else if (N === 4) {
      const mid = Math.sqrt(rFirst * rLast);
      for (const [r2, r3] of [[mn, ext], [ext, mn], [mid, ext], [mn, mid]])
        for (const e1 of [xmin * 0.7, xmin * 2])
          for (const e2f of [1.5, 5])
            for (const e3f of [1, 4]) starts.push([rFirst, r2, r3, rLast, e1, e1 * e2f, (e1 + e1 * e2f) * e3f]);
    } else throw new Error('solo 2, 3 o 4 capas');
    // Límites físicos de búsqueda (ln): ρ dentro de [mín/50, máx·50] de lo medido;
    // espesores dentro de [x_mín/10, 3·x_máx], que es lo que el rango de distancias medido puede resolver.
    const lo = [], hi = [];
    for (let i = 0; i < N; i++) { lo.push(Math.log(mn / 50)); hi.push(Math.log(ext * 50)); }
    for (let i = 0; i < N - 1; i++) { lo.push(Math.log(xmin / 10)); hi.push(Math.log(3 * xmax)); }
    const clampP = p => p.map((v, j) => Math.min(hi[j], Math.max(lo[j], v)));
    // evaluar costo inicial y refinar las mejores
    const scored = starts.map(s => { const p = clampP(s.map(Math.log)); return { p, c: sumsq(residuals(p, N, geoms, logObs)) }; })
      .sort((a, b) => a.c - b.c).slice(0, N === 2 ? 4 : N === 3 ? 6 : 5);
    let best = null;
    for (const s of scored) {
      const r = lm(s.p, N, geoms, logObs, 80, lo, hi);
      if (!best || r.cost < best.cost) best = r;
    }
    const m = unpack(best.p, N);
    const model = geoms.map(g => rhoApp(g, m.rho, m.h));
    const relErr = model.map((v, i) => v / rhoObs[i] - 1);
    const rms = Math.sqrt(relErr.reduce((s, v) => s + v * v, 0) / relErr.length);
    // Parámetros que quedaron en un límite no están determinados por los datos: se informa, no se oculta.
    const atBound = best.p.map((v, j) => Math.abs(v - lo[j]) < 1e-6 || Math.abs(v - hi[j]) < 1e-6);
    const depthTotal = m.h.reduce((a, b) => a + b, 0);
    return { rho: m.rho, h: m.h, model, relErr, rmsPct: 100 * rms, iters: best.iters, atBound, deepBeyond: depthTotal > xmax };
  }

  // Tipo de curva (H, K, A, Q) para cada trío consecutivo de capas: 3 capas → 'K', 4 capas → 'HK', etc.
  function triType(a, b, c) {
    if (a > b && b < c) return 'H';
    if (a < b && b > c) return 'K';
    if (a < b && b < c) return 'A';
    if (a > b && b > c) return 'Q';
    return '?';
  }
  function curveType(rho) {
    if (rho.length < 3) return rho[1] > rho[0] ? 'ascendente (ρ1 < ρ2)' : 'descendente (ρ1 > ρ2)';
    let t = '';
    for (let i = 0; i + 2 < rho.length; i++) t += triType(rho[i], rho[i + 1], rho[i + 2]);
    return t;
  }
  // Cambios de sentido de la curva de terreno (máximos y mínimos locales), sobre log ρa ordenado por distancia.
  // Para no contar el ruido de lectura se usa la media móvil de 3 puntos de log ρa y se ignoran
  // variaciones menores que 'tolPct' % entre extremos consecutivos.
  function turningPoints(xs, ys, tolPct) {
    const idx = xs.map((x, i) => i).sort((a, b) => xs[a] - xs[b]);
    const ly = idx.map(i => Math.log(ys[i]));
    const sm = ly.map((v, i) => i === 0 || i === ly.length - 1 ? v : (ly[i - 1] + v + ly[i + 1]) / 3);
    const tol = Math.log(1 + tolPct / 100);
    const ext = [{ i: 0, v: sm[0] }];
    let dir = 0;
    for (let i = 1; i < sm.length; i++) {
      const last = ext[ext.length - 1];
      const d = sm[i] - last.v;
      if (dir === 0) { if (Math.abs(d) > tol) { dir = Math.sign(d); ext.push({ i, v: sm[i] }); } }
      else if (Math.sign(d) === dir) { last.i = i; last.v = sm[i]; }
      else if (Math.abs(d) > tol) { dir = -dir; ext.push({ i, v: sm[i] }); }
    }
    // ext = [inicio, extremos..., término]; extremos interiores = cambios de sentido
    const turns = ext.slice(1, -1).map(e => ({ x: xs[idx[e.i]], y: ys[idx[e.i]], kind: '' }));
    ext.slice(1, -1).forEach((e, k) => { turns[k].kind = e.v > ext[k].v ? 'máximo' : 'mínimo'; });
    return { turns, layers: turns.length + 2 > 2 ? turns.length + 2 : 2 };
  }

  return { W, W2image, kernel, rhoApp, geomWenner, geomSchlumberger, geomSchlumbergerNA, fit, curveType, turningPoints, besselJ };
})();
if (typeof module !== 'undefined') module.exports = PTCore;
