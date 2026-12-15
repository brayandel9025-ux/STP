// Resistividad equivalente de Burgsdorf-Yakobs (apuntes INACAP, "Resistividad equivalente del terreno").
// Entradas explícitas, sin valores por defecto:
//   rho: [ρ1..ρn] (Ω·m), E: [E1..E(n-1)] espesores (m) — la última capa es semi-infinita
//   S: superficie de la puesta a tierra (m²), he: profundidad máxima de los electrodos (m) = t + L con barras, t sin barras
const BY = (() => {
  function calc(rho, E, S, he) {
    const n = rho.length;
    if (n < 1 || E.length !== n - 1) throw new Error('Se necesitan n resistividades y n−1 espesores.');
    rho.forEach((p, i) => { if (!(p > 0) || !isFinite(p)) throw new Error(`ρ${i + 1} debe ser un número positivo finito.`); });
    E.forEach((e, i) => { if (!(e > 0) || !isFinite(e)) throw new Error(`E${i + 1} debe ser un número positivo.`); });
    if (!(S > 0)) throw new Error('La superficie S debe ser positiva.');
    if (!(he > 0)) throw new Error('La profundidad he debe ser positiva.');
    const r = Math.sqrt(S / Math.PI);
    if (!(r > he)) throw new Error(`El método requiere r > he: r = √(S/π) = ${r.toFixed(3).replace('.', ',')} m no es mayor que he = ${String(he).replace('.', ',')} m (r0 sería imaginario).`);
    const r0 = Math.sqrt(r * r - he * he);
    const q = Math.sqrt(2 * r * (r + he));
    // profundidades acumuladas; la última capa llega a ∞
    const h = []; let acc = 0;
    for (let i = 0; i < n - 1; i++) { acc += E[i]; h.push(acc); }
    h.push(Infinity);
    const B = 4 * q * q * r0 * r0;
    const rows = h.map((hi, i) => {
      let v;
      if (hi === Infinity) v = 0; // h → ∞ ⇒ v → 0 ⇒ F = 1
      else {
        const A = q * q + hi * hi + r0 * r0;
        const disc = A * A - B;
        if (disc < -1e-12 * A * A) throw new Error('discriminante negativo en v' + (i + 1));
        // v² = ½[A − √(A² − B)] escrito como ½·B/(A + √(A² − B)) para evitar cancelación cuando h es grande
        v = Math.sqrt(0.5 * B / (A + Math.sqrt(Math.max(0, disc))));
      }
      const F = Math.sqrt(Math.max(0, 1 - (v / r0) ** 2));
      return { i: i + 1, h: hi, v, F, rho: rho[i] };
    });
    let den = 0, Fprev = 0; // F0 = 0 (h0 = 0 ⇒ v0 = r0)
    for (const row of rows) { row.term = (row.F - Fprev) / row.rho; den += row.term; Fprev = row.F; }
    const Fn = rows[rows.length - 1].F;
    return { r, r0, q, he, rows, Fn, den, rhoEq: Fn / den };
  }
  return { calc };
})();
if (typeof module !== 'undefined') module.exports = BY;
