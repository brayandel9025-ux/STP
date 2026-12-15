{
const $ = id => document.getElementById(id);
// formato numérico con coma decimal (Chile)
const fmt = (v, d = 3) => { if (!isFinite(v)) return '—'; const a = Math.abs(v); let s = a >= 10 ** d ? v.toFixed(0) : a >= 100 && d < 3 ? v.toFixed(0) : v.toPrecision(d); if (s.includes('.') && !s.includes('e')) s = s.replace(/0+$/, '').replace(/\.$/, ''); return s.replace('.', ','); };
const num = s => { const t = String(s).trim().replace(/\s/g, '').replace(',', '.'); if (t === '') return NaN; return Number(t); };
// Fórmulas en notación matemática con KaTeX (si no carga, se muestra el texto lineal)
const kd = v => fmt(v, 4).replace(',', '{,}'); // número con coma decimal para TeX
const tex = (t, plain, display) => { try { if (window.katex) return katex.renderToString(t, { throwOnError: true, displayMode: !!display, output: 'html' }); } catch (e) {} return esc(plain || t); };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TOL_TURN = 5; // % mínimo entre extremos para contar un cambio de sentido
const N_STD = [0.1, 0.2, 0.3, 0.5, 0.7, 1, 2, 3, 5, 10, 15, 25]; // números de curva n = E2/E1 de la hoja patrón de 3 capas
// familia de 2 capas en pasos de K = (ρ2−ρ1)/(ρ2+ρ1)
const KLIST = [-0.98, -0.95, -0.9, -0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98];

let rows = []; // {d1, d2, lect, nota}; d2 solo en Schlumberger; lect = null en lecturas planificadas aún no medidas
const hasLect = r => r.lect > 0;
const validIdx = () => rows.map((r, i) => i).filter(i => hasLect(rows[i]));
let fits = null, sel = 2, turns = null;
let CAT = null, om = null, omSel = 0; // catálogo Orellana-Mooney, resultados de homologación y curva elegida

const cfg = () => ({ m: $('metodo').value, n: $('notacion').value, u: $('unidad').value, b: num($('prof').value) });
function cols(c) {
  if (c.m === 'W') return ['a (m)'];
  return c.n === 'LA' ? ['L (m)', 'a (m)'] : c.n === 'NA' ? ['n', 'a (m)'] : ['AB/2 (m)', 'MN/2 (m)'];
}
function geom(r, c) {
  if (c.m === 'W') {
    if (!(c.b >= 0)) throw new Error('La profundidad b debe ser un número ≥ 0.');
    return PTCore.geomWenner(r.d1, c.u === 'OHM' ? c.b : 0);
  }
  if (c.n === 'LA') { if (!(r.d1 > r.d2 / 2)) throw new Error(`L = ${fmt(r.d1)} m debe ser mayor que a/2 = ${fmt(r.d2 / 2)} m (n > 0).`); return PTCore.geomSchlumberger(r.d1, r.d2 / 2); }
  return c.n === 'NA' ? PTCore.geomSchlumbergerNA(r.d1, r.d2) : PTCore.geomSchlumberger(r.d1, r.d2);
}
const rhoA = (r, g, c) => c.u === 'OHM' ? g.k * r.lect : r.lect;
const nOf = g => (g.x - (g.AN - g.AM) / 2) / (g.AN - g.AM); // n = (2L − a)/(2a), con a = MN

function ui() {
  const c = cfg(), cl = cols(c), ul = c.u === 'OHM' ? 'Resistencia R (Ω)' : 'ρ medida (Ω·m)';
  $('l-notacion').hidden = c.m !== 'S';
  $('l-b').hidden = !(c.m === 'W' && c.u === 'OHM');
  $('lab1').textContent = cl[0];
  $('la2').hidden = cl.length < 2; if (cl[1]) $('lab2').textContent = cl[1];
  $('in2').required = cl.length > 1;
  $('lab3').textContent = ul;
  const F = c.u === 'OHMM' ? null
    : c.m === 'W' ? (c.b > 0 ? ['\\rho=\\dfrac{4\\pi\\,a\\,R}{1+\\dfrac{2a}{\\sqrt{a^2+4b^2}}-\\dfrac{a}{\\sqrt{a^2+b^2}}}', 'ρ = 4πaR / (1 + 2a/√(a²+4b²) − a/√(a²+b²))', 'IEEE 81-2025, ec. 2 (picas enterradas a una profundidad b).']
                              : ['\\rho=2\\pi\\,a\\,R', 'ρ = 2·π·a·R', 'IEEE 81-2025, ec. 1. Si las picas se entierran más de 0,1·a, ingresa b en «Más opciones».'])
    : c.n === 'LA' ? ['n=\\dfrac{2L-a}{2a}\\qquad \\rho=\\pi\\,R\\,a\\,n\\,(n+1)', 'n = (2L − a)/(2a) · ρ = π·R·a·n·(n+1)', 'Equivale a la ec. 3 de IEEE 81-2025, ρ = πc(c+d)R/d, con c = n·a y d = a.']
    : c.n === 'NA' ? ['\\rho=\\pi\\,R\\,a\\,n\\,(n+1)', 'ρ = π·R·a·n·(n+1)', 'a = MN; distancia corriente–potencial = n·a.']
    : ['\\rho=\\dfrac{\\pi\\,(L^2-l^2)\\,R}{2\\,l}', 'ρ = π·(L² − l²)·R / (2l)', 'L = AB/2, l = MN/2.'];
  $('formula').innerHTML = F ? `<span class="fx">${tex(F[0], F[1], true)}</span><span class="small">${esc(F[2])}</span>` : '<span class="small">Las lecturas ya están en Ω·m: se usan directamente como resistividad aparente.</span>';
  $('pegar-ayuda').textContent = 'Columnas: ' + cl.join(' · ') + ' · ' + ul + '. Separadas por tabulación (copiado de Excel), punto y coma o espacios. Se acepta coma decimal.';
  render();
}

function render() {
  const c = cfg(), cl = cols(c), showN = c.m === 'S' && c.n !== 'NA';
  const res = !!(om || fits);
  const head = [['N°', 'c-num'], ...cl.map(h => [h, '']), ['Picas desde el centro (m)', 'c-ubic'], ...(showN ? [['n', '']] : []), [c.u === 'OHM' ? 'R (Ω)' : 'ρ medida (Ω·m)', ''], ['ρ (Ω·m)', ''], ...(res ? [['Curva', 'c-res'], ['Error', 'c-res']] : []), ['', '']];
  $('tabla').tHead.innerHTML = '<tr>' + head.map(([h, k]) => `<th${k ? ` class="${k}"` : ''}>${esc(h)}</th>`).join('') + '</tr>';
  const f = fits && fits[sel];
  $('tabla').tBodies[0].innerHTML = rows.map((r, i) => {
    let g, rho, rTxt = '—', bad = '', nTxt = ['—', '—'];
    let ubic = '—';
    try { g = geom(r, c); const l = (g.AN - g.AM) / 2; ubic = c.m === 'W' ? `M, N ±${fmt(r.d1 / 2, 3)} · A, B ±${fmt(1.5 * r.d1, 3)}` : `M, N ±${fmt(l, 3)} · A, B ±${fmt(g.x, 3)}`; if (hasLect(r)) { rho = rhoA(r, g, c); rTxt = fmt(rho, 4); } if (showN) { const n = nOf(g); nTxt = [fmt(n, 4) + (n <= 2 || n >= 30 ? ' <span title="IEEE 81-2025, 7.3.3: conviene AB/MN > 5 (n > 2) y c/d < 30" style="color:var(--acc)">⚠</span>' : ''), fmt(n + 1, 4)]; } } catch (e) { bad = esc(e.message); }
    const j = om ? om.idx.indexOf(i) : fits ? fits.idx.indexOf(i) : -1;
    const mod = j < 0 ? NaN : om ? om.model[j] : f ? f.model[j] : NaN, er = isFinite(mod) && isFinite(rho) ? 100 * (mod / rho - 1) : NaN;
    const lv = hasLect(r) ? String(r.lect).replace('.', ',') : '';
    const L = h => ` data-l="${esc(h)}"`;
    return `<tr${hasLect(r) ? '' : ' class="pend"'}><td class="c-num"${L('N°')}>${i + 1}${r.nota ? `<span title="${esc(r.nota)}" style="color:var(--acc)">*</span>` : ''}</td><td${L(cl[0])}>${fmt(r.d1, 4)}</td>${cl.length > 1 ? `<td${L(cl[1])}>${fmt(r.d2, 4)}</td>` : ''}<td class="c-ubic">${ubic}</td>${showN ? `<td${L('n')}>${nTxt[0]}</td>` : ''}<td class="c-lec"${L(c.u === 'OHM' ? 'R (Ω)' : 'Lectura (Ω·m)')}><input class="lect" data-i="${i}" inputmode="decimal" value="${esc(lv)}" placeholder="anotar" aria-label="Lectura de la medición ${i + 1}"></td><td${L('ρ (Ω·m)')}><b>${bad ? '<span style="color:var(--acc);white-space:normal">' + bad + '</span>' : rTxt}</b></td>${res ? `<td class="c-res">${fmt(mod, 4)}</td><td class="c-res">${isFinite(er) ? (er > 0 ? '+' : '') + fmt(er, 2) + ' %' : '—'}</td>` : ''}<td class="del"><button type="button" data-i="${i}" aria-label="Eliminar medición ${i + 1}">✕</button></td></tr>`;
  }).join('');
  $('vacio').hidden = rows.length > 0;
  $('leyenda-tabla').hidden = !rows.some(r => r.nota);
  if (schemaRow >= rows.length) schemaRow = -1;
  if (typeof drawSchema === 'function') drawSchema();
  if (typeof estadoSondeo === 'function') estadoSondeo();
  let nLo = 0, nHi = 0;
  if (c.m === 'S') for (const r of rows) { try { const n = nOf(geom(r, c)); if (n <= 2) nLo++; if (n >= 30) nHi++; } catch {} }
  const av = [];
  if (nLo) av.push(`${nLo} lectura${nLo > 1 ? 's' : ''} con AB/MN ≤ 5 (n ≤ 2): IEEE 81-2025 (7.3.3) indica que algunos programas de interpretación requieren AB/MN > 5. La ρ es exacta para esa geometría, pero conviene partir con un MN más chico.`);
  if (nHi) av.push(`${nHi} lectura${nHi > 1 ? 's' : ''} con c/d ≥ 30 (n ≥ 30): IEEE 81-2025 (7.3.3) recomienda aumentar MN para mantener c/d < 30 y una buena resolución del instrumento (con lectura de empalme).`);
  $('aviso-n').hidden = !av.length;
  $('aviso-n').textContent = av.map(t => '⚠ ' + t).join(' ');
  save();
  drawMain();
}

function msg(t, kind) { const m = $('msg'); m.className = 'msg ' + (t ? kind : ''); m.textContent = t || ''; }
const IDLE = 'Agrega al menos 4 mediciones y presiona «Buscar curva de Orellana-Mooney».';
function invalidate() { $('fino').hidden = true; if (fits || om) { fits = null; om = null; turns = null; $('modelos').innerHTML = ''; $('om').innerHTML = ''; $('veredicto').textContent = 'Los datos cambiaron: presiona «Buscar curva de Orellana-Mooney» para recalcular.'; drawPatron(); } }

function addRow(vals) {
  const c = cfg(), need = cols(c).length + 1;
  if (vals.length < need) throw new Error(`Se esperaban ${need} columnas (${cols(c).join(', ')}, lectura) y llegaron ${vals.length}.`);
  const v = vals.slice(0, need).map(num);
  v.forEach((x, j) => { if (!(x > 0)) throw new Error(`Valor no válido «${vals[j]}»: todas las distancias y lecturas deben ser números positivos.`); });
  const r = need === 3 ? { d1: v[0], d2: v[1], lect: v[2] } : { d1: v[0], lect: v[1] };
  geom(r, c); // valida la geometría
  rows.push(r);
}

$('f-add').addEventListener('submit', e => {
  e.preventDefault();
  const c = cfg(), vals = [$('in1').value];
  if (cols(c).length > 1) vals.push($('in2').value);
  vals.push($('in3').value);
  try {
    addRow(vals); msg(''); invalidate(); render();
    $('in1').value = ''; $('in3').value = '';
    if (!(c.m === 'S' && c.n !== 'LL')) $('in2').value = ''; // en Schlumberger «a» suele quedar fija
    $('in1').focus();
  } catch (err) { msg(err.message, 'err'); }
});
$('tabla').addEventListener('change', e => {
  const el = e.target; if (!el.classList.contains('lect')) return;
  const i = +el.dataset.i, t = el.value.trim(), v = num(t);
  if (t === '') rows[i].lect = null;
  else if (v > 0) rows[i].lect = v;
  else { msg(`Lectura no válida «${t}» en la medición ${i + 1}: debe ser un número positivo.`, 'err'); el.value = hasLect(rows[i]) ? String(rows[i].lect).replace('.', ',') : ''; return; }
  msg(''); invalidate(); render();
  const next = $('tabla').querySelector(`input.lect[data-i="${i + 1}"]`); if (next) next.focus();
});
$('tabla').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('lect')) { e.preventDefault(); e.target.blur(); } });
$('tabla').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; rows.splice(+b.dataset.i, 1); invalidate(); render(); });

function parseText(txt) {
  const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(l => l);
  let added = 0; const skipped = [];
  for (const l of lines) {
    let parts = l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : /\s/.test(l) ? l.split(/\s+/) : l.split(',');
    parts = parts.map(p => p.trim()).filter(p => p !== '');
    if (parts.every(p => isNaN(num(p)))) { skipped.push(l); continue; } // encabezado
    addRow(parts); added++;
  }
  return { added, skipped };
}
$('b-pegar').addEventListener('click', () => {
  const n0 = rows.length;
  try { const r = parseText($('pegar').value); msg(`Se agregaron ${r.added} mediciones` + (r.skipped.length ? ` (se omitió el encabezado «${r.skipped[0]}»)` : '') + '.', 'info'); $('pegar').value = ''; }
  catch (err) { rows.length = n0; msg('No se agregó nada. ' + err.message, 'err'); }
  invalidate(); render();
});
$('archivo').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const n0 = rows.length;
  try { const r = parseText(await f.text()); msg(`Archivo «${f.name}»: ${r.added} mediciones agregadas.`, 'info'); }
  catch (err) { rows.length = n0; msg('No se agregó nada del archivo. ' + err.message, 'err'); }
  e.target.value = ''; invalidate(); render();
});

// Al cambiar método, columnas o unidad, las filas cambian de significado: se vacía la tabla.
let lastCfg = null;
const cfgKey = () => { const c = cfg(); return c.m + (c.m === 'S' ? c.n : '') + c.u; };
['metodo', 'notacion', 'unidad', 'prof', 'tabla-om'].forEach(id => $(id).addEventListener('change', () => {
  const key = cfgKey();
  if (rows.length && lastCfg !== key) { rows = []; planCola = []; msg('Cambiaste el método, las columnas o la unidad: la tabla se vació para no mezclar mediciones.', 'info'); }
  lastCfg = key; invalidate(); ui(); planSafe();
}));


// ---------- Plan de mediciones ----------
// Largo del ala según RIC N°06, Anexo 6.6: hasta 100 m; 50 m si no hay terreno; excepcionalmente 30 m.
// "Ala" = distancia del centro a la pica de corriente más lejana (AB/2 en Schlumberger, 1,5a en Wenner).
// Separaciones: progresión aproximadamente geométrica con números redondos (IEEE 81-2025, 7.4.6).
// Schlumberger IEEE: AB/MN > 5 (c > 2d) y c/d < 30, aumentando MN con lecturas de empalme (7.3.3).
const W_SEQ = [0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 75, 100, 150, 200]; // ejemplo de 7.4.6
const S_SEQ = [0.6, 0.8, 1, 1.3, 1.6, 2, 2.5, 3, 4, 5, 6, 8, 10, 13, 16, 20, 25, 30, 40, 50, 60, 80, 100, 130, 160, 200, 250, 300];
const MN_STAGES = [1, 4, 10, 20, 40];
const PRIMERAS = 12; // mediciones que se muestran al cargar el plan
let planCola = []; // distancias del plan que aún no están en la tabla
const ALA_RIC = 100; // m, ala de medición del RIC N°06 (Anexo 6.6)
const upTo = (seq, max) => { const i = seq.findIndex(v => v >= max); return i < 0 ? seq.slice() : seq.slice(0, i + 1); };
function ricTxt(ala) {
  return ala >= 100 ? `Ala máxima ${fmt(ala)} m: cumple el ala de 100 m del RIC N°06 (Anexo 6.6)`
    : ala >= 50 ? `Ala máxima ${fmt(ala)} m: el RIC N°06 la acepta solo si no hay terreno para 100 m`
    : ala >= 30 ? `Ala máxima ${fmt(ala)} m: el RIC N°06 la acepta solo excepcionalmente, por condiciones extremas`
    : `Ala máxima ${fmt(ala)} m: menor que los 30 m que el RIC N°06 acepta como mínimo excepcional`;
}
function planRows(c) {
  const ala = ALA_RIC;
  if (c.m === 'W') return upTo(W_SEQ, ala / 1.5).map(a => ({ a }));
  if ($('plan-MN').value === 'F1') // MN = a = 1 m fijo (convención de los apuntes); n = (2L − a)/(2a) > 0 exige L > 0,5 m
    return upTo(S_SEQ, ala).filter(L => L > 0.5).map(L => ({ L, d: 1 }));
  const out = [];
  let k = 0, prevL = null;
  for (const L of upTo(S_SEQ, ala)) {
    const d = MN_STAGES[k], cc = L - d / 2;
    if (!(cc > 2 * d)) continue; // aún no cumple AB/MN > 5 con este MN
    if (cc / d >= 25 && k + 1 < MN_STAGES.length) {
      const d2 = MN_STAGES[k + 1];
      if (L - d2 / 2 > 2 * d2) { // cambio de MN con empalme: dos aberturas medidas con ambos MN
        if (prevL !== null && prevL - d2 / 2 > 2 * d2) { out[out.length - 1].nota = 'empalme'; out.push({ L: prevL, d: d2, nota: 'empalme' }); }
        out.push({ L, d, nota: 'empalme' }, { L, d: d2, nota: 'empalme' });
        k++; prevL = L; continue;
      }
    }
    out.push({ L, d }); prevL = L;
  }
  return out;
}
function planInfo() {
  const c = cfg();
  $('plan-lMN').hidden = c.m !== 'S';
  const p = planRows(c), ala = Math.max(...p.map(r => c.m === 'W' ? 1.5 * r.a : r.L));
  const first = c.m === 'W' ? p[0].a : p[0].L, last = c.m === 'W' ? Math.max(...p.map(r => r.a)) : ala;
  $('plan-info').textContent = `${p.length} lecturas, ${c.m === 'W' ? 'a' : 'AB/2'} = ${fmt(first)} … ${fmt(last)} m`
    + (c.m === 'S' ? (new Set(p.map(r => r.d)).size > 1 ? `, MN ${[...new Set(p.map(r => r.d))].map(v => fmt(v)).join(' · ')} m con empalmes` : `, MN = ${fmt(p[0].d)} m fijo`) : '')
    + '. ' + ricTxt(ala) + '.';
}
const planSafe = () => { try { planInfo(); } catch (e) { $('plan-info').textContent = e.message; } };
['plan-MN'].forEach(id => $(id).addEventListener('change', planSafe));
$('plan-cargar').addEventListener('click', () => {
  const c = cfg();
  try {
    if (rows.some(hasLect)) throw new Error('La tabla ya tiene mediciones. Usa «Borrar todo» antes de cargar un plan nuevo.');
    const p = planRows(c);
    const all = c.m === 'W' ? p.map(r => ({ d1: r.a, lect: null }))
      : p.map(r => c.n === 'LA' ? { d1: r.L, d2: r.d, lect: null, nota: r.nota } : c.n === 'NA' ? { d1: (r.L - r.d / 2) / r.d, d2: r.d, lect: null, nota: r.nota } : { d1: r.L, d2: r.d / 2, lect: null, nota: r.nota });
    rows = all.slice(0, PRIMERAS); planCola = all.slice(PRIMERAS); // se muestran las primeras 12; el resto se agrega con «+»
    invalidate(); render();
    msg('Distancias cargadas: anota cada lectura a medida que mides. Con «+» agregas las siguientes.', 'info');
    const firstIn = $('tabla').querySelector('input.lect'); if (firstIn) firstIn.focus();
  } catch (e) { msg(e.message, 'err'); }
});
$('b-mas').addEventListener('click', () => {
  const c = cfg();
  if (planCola.length) rows.push(planCola.shift());
  else { // plan terminado: se agrega la siguiente distancia de la misma progresión
    const last = rows[rows.length - 1];
    if (!last) { msg('Primero carga las distancias del paso 2.', 'err'); return; }
    const seq = c.m === 'W' ? W_SEQ : S_SEQ, nx = seq.find(v => v > last.d1 * 1.0001);
    if (c.m === 'S' && c.n === 'NA') { msg('Con la notación «n y a» agrega la medición desde «Más opciones».', 'err'); return; }
    if (!nx) { msg('Se llegó al final de la secuencia de distancias; agrega más desde «Más opciones».', 'err'); return; }
    rows.push(c.m === 'W' ? { d1: nx, lect: null } : { d1: nx, d2: last.d2, lect: null });
  }
  invalidate(); render();
  const inp = $('tabla').querySelector(`input.lect[data-i="${rows.length - 1}"]`); if (inp) inp.focus();
});
// Estado del sondeo, que se actualiza con cada lectura ingresada:
// avance, ala alcanzada y si la curva ya se aplanó (IEEE 81-2025, 7.4.5).
// Criterio explícito de "aplanada": las 3 lecturas de mayor distancia difieren entre sí en 10 % o menos.
const PLANO_PCT = 10;
function masBtn() {
  const c = cfg(), b = $('b-mas'); b.hidden = !rows.length;
  if (!rows.length) return;
  const nx = planCola[0], seq = c.m === 'W' ? W_SEQ : S_SEQ;
  const v = nx ? nx.d1 : seq.find(x => x > rows[rows.length - 1].d1 * 1.0001);
  b.textContent = v ? `+ Agregar medición N° ${rows.length + 1} (${c.m === 'W' ? 'a' : cols(c)[0].split(' ')[0]} = ${fmt(v)} m)` + (planCola.length ? ` · quedan ${planCola.length} del plan` : '') : '+ Agregar medición';
}
function estadoSondeo() {
  const c = cfg(), el = $('estado');
  const done = [];
  rows.forEach(r => { if (!hasLect(r)) return; try { const g = geom(r, c); done.push({ x: g.x, ala: c.m === 'W' ? 1.5 * r.d1 : g.x, rho: rhoA(r, g, c) }); } catch {} });
  masBtn();
  if (!rows.length || !done.length) { el.hidden = true; return; }
  el.hidden = false;
  done.sort((p, q) => p.x - q.x);
  const ala = done[done.length - 1].ala;
  let plano = '';
  if (done.length >= 3) {
    const last3 = done.slice(-3).map(d => d.rho), var3 = 100 * (Math.max(...last3) / Math.min(...last3) - 1);
    plano = var3 <= PLANO_PCT ? ` La curva se aplanó: las 3 últimas lecturas difieren ${fmt(var3, 2)} % (criterio ≤ ${PLANO_PCT} %, IEEE 81-2025, 7.4.5).`
      : ` La curva aún no se aplana (las 3 últimas lecturas difieren ${fmt(var3, 2)} %): conviene seguir abriendo (7.4.5).`;
  }
  const pend = rows.some(r => !hasLect(r)) || planCola.length > 0;
  el.textContent = `${done.length} de ${rows.length + planCola.length} lecturas anotadas. ` + (pend ? `Ala alcanzada: ${fmt(ala)} m (el RIC N°06 pide llegar a 100 m).` : `${ricTxt(ala).replace('Ala máxima', 'Ala alcanzada')}.`) + plano;
}

// ---------- Esquema de la medición en terreno ----------
// Dibujo esquemático (no a escala) de las cuatro picas, el telurómetro y las distancias.
// Si hay una fila seleccionada, muestra sus distancias reales medidas desde el centro.
let schemaRow = -1;
function drawSchema() {
  const c = cfg(), svg = $('esquema');
  const r = rows[schemaRow];
  let g = null; try { if (r) g = geom(r, c); } catch { g = null; }
  const W = c.m === 'W';
  const yG = 120; // línea de terreno
  const X = W ? { A: 75, M: 245, N: 415, B: 585 } : { A: 60, M: 300, N: 360, B: 600 };
  const f3 = v => fmt(v, 3);
  // valores (m)
  let lab;
  if (W) {
    const a = r ? r.d1 : null;
    lab = { seg: a ? [`a = ${f3(a)} m`, `a = ${f3(a)} m`, `a = ${f3(a)} m`] : ['a', 'a', 'a'],
      pos: a ? { A: `−${f3(1.5 * a)}`, M: `−${f3(a / 2)}`, N: `+${f3(a / 2)}`, B: `+${f3(1.5 * a)}` } : { A: '−1,5a', M: '−a/2', N: '+a/2', B: '+1,5a' },
      total: a ? `apertura total 3a = ${f3(3 * a)} m` : 'apertura total = 3a', b: a ? `b ≤ 0,1·a = ${f3(0.1 * a)} m` : 'b ≤ 0,1·a' };
  } else {
    const d = g ? (g.AN - g.AM) : null, L = g ? g.x : null, cc = g ? L - d / 2 : null;
    lab = { seg: g ? [`c = ${f3(cc)} m`, `d = ${f3(d)} m`, `c = ${f3(cc)} m`] : ['c = n·a', 'd = a (MN)', 'c = n·a'],
      pos: g ? { A: `−${f3(L)}`, M: `−${f3(d / 2)}`, N: `+${f3(d / 2)}`, B: `+${f3(L)}` } : { A: '−L', M: '−a/2', N: '+a/2', B: '+L' },
      total: g ? `AB = 2L = ${f3(2 * L)} m · L = AB/2 = ${f3(L)} m · n = ${f3(nOf(g))}` : 'AB = 2L · L = AB/2 (centro a la pica de corriente)', b: 'b (profundidad de la pica)' };
  }
  const cur = 'var(--acc2)', pot = 'var(--acc)', ink = 'var(--ink)', mute = 'var(--mute)';
  const pica = (x, col) => `<line x1="${x}" x2="${x}" y1="${yG - 6}" y2="${yG + 26}" stroke="${col}" stroke-width="5" stroke-linecap="round"/><circle cx="${x}" cy="${yG - 6}" r="5" fill="${col}"/>`;
  const txt = (x, y, t, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.a || 'middle'}" font-size="${o.s || 13}" font-weight="${o.w || 400}" fill="${o.c || ink}">${esc(t)}</text>`;
  // telurómetro y cables
  const tx = 330, ty = 18, term = { C1: tx - 66, P1: tx - 22, P2: tx + 22, C2: tx + 66 };
  let s = `<rect x="${tx - 95}" y="${ty}" width="190" height="50" rx="6" fill="none" stroke="${ink}" stroke-width="1.5"/>` + txt(tx, ty + 16, 'Telurómetro', { s: 12, w: 700 });
  for (const [k, x] of Object.entries(term)) s += `<circle cx="${x}" cy="${ty + 42}" r="4" fill="${k[0] === 'C' ? cur : pot}"/>` + txt(x, ty + 33, k, { s: 11, c: k[0] === 'C' ? cur : pot, w: 700 });
  const wire = (from, to, col, lift) => `<polyline points="${from},${ty + 46} ${from},${lift} ${to},${lift} ${to},${yG - 11}" fill="none" stroke="${col}" stroke-width="2"/>`;
  s += wire(term.C1, X.A, cur, 82) + wire(term.C2, X.B, cur, 82) + wire(term.P1, X.M, pot, 96) + wire(term.P2, X.N, pot, 96);
  // terreno
  s += `<line x1="20" x2="640" y1="${yG}" y2="${yG}" stroke="${mute}" stroke-width="1.5"/>` + txt((X.A + X.M) / 2, yG - 6, 'superficie del terreno', { s: 11, c: mute });
  s += `<line x1="${(X.M + X.N) / 2}" x2="${(X.M + X.N) / 2}" y1="${yG - 4}" y2="${yG + 44}" stroke="${mute}" stroke-dasharray="3 3"/>` + txt((X.M + X.N) / 2, yG + 56, 'centro (0)', { s: 11, c: mute });
  s += pica(X.A, cur) + pica(X.M, pot) + pica(X.N, pot) + pica(X.B, cur);
  // nombres de picas
  const nm = { A: ['A (C1)', 'corriente'], M: ['M (P1)', 'potencial'], N: ['N (P2)', 'potencial'], B: ['B (C2)', 'corriente'] };
  for (const k of ['A', 'M', 'N', 'B']) {
    const col = k === 'A' || k === 'B' ? cur : pot, dx = !W && k === 'M' ? -12 : !W && k === 'N' ? 12 : 0, an = !W && k === 'M' ? 'end' : !W && k === 'N' ? 'start' : 'middle';
    s += txt(X[k] + dx, yG + 44, nm[k][0], { w: 700, c: col, a: an }) + txt(X[k] + dx, yG + 58, nm[k][1], { s: 11, c: mute, a: an }) + txt(X[k] + dx, yG + 72, `${lab.pos[k]}${r ? ' m' : ''}`, { s: 11, c: ink, a: an });
  }
  // cotas
  const yD = yG + 96, cota = (x1, x2, t) => `<line x1="${x1}" x2="${x2}" y1="${yD}" y2="${yD}" stroke="${ink}" stroke-width="1"/><line x1="${x1}" x2="${x1}" y1="${yD - 6}" y2="${yD + 6}" stroke="${ink}"/><line x1="${x2}" x2="${x2}" y1="${yD - 6}" y2="${yD + 6}" stroke="${ink}"/>` + txt((x1 + x2) / 2, yD - 5, t, { s: 12, w: 700 });
  s += cota(X.A, X.M, lab.seg[0]) + cota(X.N, X.B, lab.seg[2]);
  s += W ? cota(X.M, X.N, lab.seg[1]) : `<line x1="${X.M}" x2="${X.N}" y1="${yD}" y2="${yD}" stroke="${ink}"/>` + txt((X.M + X.N) / 2, yD + 16, lab.seg[1], { s: 12, w: 700 });
  s += txt(330, yD + 34, lab.total, { s: 12, c: mute });
  // profundidad b
  s += `<line x1="${X.B + 12}" x2="${X.B + 12}" y1="${yG}" y2="${yG + 26}" stroke="${mute}"/><line x1="${X.B + 8}" x2="${X.B + 16}" y1="${yG + 26}" y2="${yG + 26}" stroke="${mute}"/>` + txt(X.B - 10, yG + 20, lab.b, { a: 'end', s: 10, c: mute });
  svg.innerHTML = s;
  $('esquema-nota').textContent = (r ? `Medición N° ${schemaRow + 1}${r.nota ? ' (' + r.nota + ')' : ''}: distancias medidas desde el centro del sondeo. ` : 'Toca una fila de la tabla para ver sus distancias. ')
    + (W ? 'Wenner: las cuatro picas a igual distancia a; en cada lectura se mueven las cuatro, simétricas respecto del centro. Esquema no a escala.'
         : 'Schlumberger: M y N fijas cerca del centro (MN = a); en cada lectura solo se alejan A y B. Al aumentar MN se repite una lectura (empalme). Esquema no a escala.');
}
$('tabla').addEventListener('focusin', e => { const el = e.target.closest('[data-i]'); if (el && !el.closest('td.del')) { schemaRow = +el.dataset.i; drawSchema(); } });
$('tabla').addEventListener('click', e => { if (e.target.closest('td.del')) return; const tr = e.target.closest('tbody tr'); if (!tr) return; schemaRow = tr.rowIndex - 1; drawSchema(); });

// Datos de las Actividades N°1 y N°2 de los apuntes (Estudio de Resistividad del Terreno)
const ACT1 = [[0.6, 11.6], [0.8, 10], [1, 9.6], [1.6, 8], [2, 7.2], [3, 7.75], [4, 7.1], [5, 4.95], [7, 4.18], [8, 2.78], [10, 1.5], [15, 0.85]];
const ACT2 = [[0.6, 127.4], [0.8, 40.8], [1, 25.5], [1.6, 11], [2, 7.6], [3, 5], [4, 3.6], [5, 2], [7, 1.2], [8, 0.7], [10, 0.3], [16, 0.1]];
function loadAct(which) {
  $('unidad').value = 'OHM'; $('prof').value = '0';
  if (which === 1) { $('metodo').value = 'W'; rows = ACT1.map(([a, R]) => ({ d1: a, lect: R })); }
  else { $('metodo').value = 'S'; $('notacion').value = 'LA'; rows = ACT2.map(([L, R]) => ({ d1: L, d2: 1, lect: R })); }
  lastCfg = cfgKey(); fits = null; om = null; turns = null; $('modelos').innerHTML = ''; $('om').innerHTML = ''; $('veredicto').textContent = IDLE;
  msg(`Datos de la Actividad N°${which} de los apuntes (${which === 1 ? 'Wenner' : 'Schlumberger, a = 1 m'}).`, 'info');
  $('b-ajustar').disabled = !CAT;
$('fino').hidden = true;
ui(); drawPatron(); planSafe();
catReady.then(drawPatron);
}
$('b-act1').addEventListener('click', () => loadAct(1));
$('b-act2').addEventListener('click', () => loadAct(2));
$('b-borrar').addEventListener('click', () => { rows = []; planCola = []; fits = null; om = null; turns = null; $('modelos').innerHTML = ''; $('om').innerHTML = ''; msg(''); $('veredicto').textContent = IDLE; render(); drawPatron(); });

// ---------- Ajuste en Web Workers (uno por número de capas) para no congelar la página ----------
const workerURL = URL.createObjectURL(new Blob([$('core').textContent + `
onmessage = e => {
  const { geoms, obs, N } = e.data;
  try { postMessage({ N, f: PTCore.fit(geoms, obs, N) }); }
  catch (err) { postMessage({ N, error: err.message }); }
};`], { type: 'text/javascript' }));
function runFit(geoms, obs, N) {
  return new Promise(res => {
    const w = new Worker(workerURL);
    w.onmessage = e => { w.terminate(); res(e.data); };
    w.onerror = e => { w.terminate(); res({ N, error: e.message || 'error en el cálculo' }); };
    w.postMessage({ geoms, obs, N });
  });
}


// ---------- Catálogo de curvas patrón de Orellana y Mooney ----------
// catalog.json: 1.526 curvas (66 láminas) recalculadas con la teoría de capas horizontales,
// muestreadas en log10(ρa/ρ1) contra log10(x/E1), para Schlumberger (MN ≪ AB) y para Wenner.
async function loadCatalog() {
  const r = await fetch('catalog.json');
  if (!r.ok) throw new Error('no se pudo cargar catalog.json (HTTP ' + r.status + ')');
  const j = await r.json();
  const dec = b64 => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Int16Array(u8.buffer); };
  const tab = { S: dec(j.S), W: dec(j.W) };
  if (tab.S.length !== j.curves.length * j.NP || tab.W.length !== j.curves.length * j.NP) throw new Error('catalog.json incompleto');
  CAT = { ...j, tab };
}
const catReady = loadCatalog().then(() => { $('b-ajustar').disabled = false; }, err => { msg('No se pudo cargar el set de curvas de Orellana-Mooney: ' + err.message, 'err'); });
// log10(ρa/ρ1) de la curva ci en lu = log10(x/E1): interpolación Catmull-Rom; a la izquierda ρa → ρ1, a la derecha se prolonga la pendiente final
function catF(tab, ci, lu) {
  const NP = CAT.NP, base = ci * NP, p = (lu - CAT.L0) / CAT.STEP, S = CAT.SCALE;
  const v = i => tab[base + Math.min(NP - 1, Math.max(0, i))] / S;
  if (p <= 0) return v(0);
  if (p >= NP - 1) return v(NP - 1) + (p - (NP - 1)) * (v(NP - 1) - v(NP - 2));
  const i = Math.floor(p), t = p - i, p0 = v(i - 1), p1 = v(i), p2 = v(i + 1), p3 = v(i + 2);
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}
// Desliza la curva ci sobre los datos (en log-log): para cada log Eaux el mejor log ρaux es el promedio de los residuos.
function matchCurve(tab, ci, lx, ly) {
  const cost = e => { const r = lx.map((x, i) => ly[i] - catF(tab, ci, x - e)); const m = r.reduce((a, b) => a + b, 0) / r.length; let c = 0; for (const v of r) c += (v - m) ** 2; return { c, m }; };
  const lmax = CAT.L0 + (CAT.NP - 1) * CAT.STEP;
  const lo = Math.max(...lx) - lmax - 0.3, hi = Math.min(...lx) - CAT.L0 + 0.3;
  let be = lo, bc = Infinity;
  for (let e = lo; e <= hi; e += 0.02) { const c = cost(e).c; if (c < bc) { bc = c; be = e; } }
  let a = be - 0.02, b = be + 0.02;
  for (let k = 0; k < 30; k++) { const m1 = b - (b - a) * 0.618, m2 = a + (b - a) * 0.618; if (cost(m1).c < cost(m2).c) b = m2; else a = m1; }
  const e = (a + b) / 2, r = cost(e);
  const relErr = lx.map((x, i) => 10 ** (catF(tab, ci, x - e) + r.m - ly[i]) - 1);
  return { ci, e, m: r.m, rms: 100 * Math.sqrt(relErr.reduce((s, v) => s + v * v, 0) / relErr.length) };
}
function runCatalog(geoms, obs, c) {
  const key = $('tabla-om').value === 'S' || c.m === 'S' ? 'S' : 'W', tab = CAT.tab[key];
  const lx = geoms.map(g => Math.log10(g.x)), ly = obs.map(Math.log10);
  const all = CAT.curves.map((_, ci) => matchCurve(tab, ci, lx, ly)).sort((p, q) => p.rms - q.rms);
  const famL = ci => CAT.fams[CAT.curves[ci].f].layers;
  const best = {}; for (const r of all) { const L = famL(r.ci); if (!best[L]) best[L] = r; }
  const want = turns && best[turns.layers] ? turns.layers : famL(all[0].ci);
  return { key, tab, lx, all, best, want, layersOf: famL };
}
const rTxt = v => v <= CAT.Z * 1.01 ? '0' : v >= CAT.INF * 0.99 ? '∞' : fmt(v, 3);
function omPick(r) { // curva elegida → resultado como en la lámina
  const cv = CAT.curves[r.ci], fam = CAT.fams[cv.f], rhoAux = 10 ** r.m, Eaux = 10 ** r.e;
  const ratios = fam.ratios || cv.rho;
  return { r, cv: { ...cv, lb: cv.lb.replace(/(\d)\.(\d)/g, '$1,$2') }, fam, rhoAux, Eaux, ratios, rho: cv.rho.map(x => x * rhoAux), E: cv.E.map(x => x * Eaux) };
}
function showOM() {
  const p = omPick(om.list[omSel]);
  om.model = om.lx.map(x => 10 ** (catF(om.tab, p.r.ci, x - p.r.e) + p.r.m));
  const lamTxt = `Lámina ${p.fam.lam} · ${p.fam.id === 'Dos capas' ? 'curvas de dos capas' : p.fam.id} · ${p.ratios.map(rTxt).join(' − ')} · curva ${p.cv.lb}`;
  const deg = p.fam.layers === 3 && (p.cv.lb === '0' || p.cv.lb === '∞') ? (p.cv.lb === '0' ? ' (curva n = 0: la capa 2 no existe, queda un terreno de 2 capas ρ1 − ρ3)' : ' (curva n = ∞: la capa 2 llega hasta el fondo, queda un terreno de 2 capas ρ1 − ρ2)') : '';
  const lines = [];
  if (p.fam.layers === 2 || deg) {
    const r2 = p.cv.rho[1];
    lines.push(['ρ1 = 1 × ρaux', fmt(p.rhoAux, 4) + ' Ω·m'], [`ρ2 = ${rTxt(r2)} × ρaux`, r2 <= CAT.Z * 1.01 ? '≈ 0 (muy conductor)' : r2 >= CAT.INF * 0.99 ? '∞ (muy resistivo)' : fmt(p.rho[1], 4) + ' Ω·m'], ['E1 = 1 × Eaux', fmt(p.Eaux, 3) + ' m'], ['E2', '∞']);
  } else {
    const nm = ['a', 'b', 'c', 'd'];
    p.ratios.forEach((x, i) => lines.push([`ρ${i + 1} = ${nm[i]} × ρaux = ${rTxt(x)} × ${fmt(p.rhoAux, 3)}`, x <= CAT.Z * 1.01 ? '≈ 0 (muy conductor)' : x >= CAT.INF * 0.99 ? '∞ (muy resistivo)' : fmt(x * p.rhoAux, 4) + ' Ω·m']));
    lines.push(['E1 = 1 × Eaux', fmt(p.Eaux, 3) + ' m']);
    if (p.fam.layers === 3) lines.push([`E2 = n × Eaux = ${p.cv.lb} × ${fmt(p.Eaux, 3)}`, fmt(p.E[1], 3) + ' m'], ['E3', '∞']);
    else lines.push([`E2 = ${fmt(p.cv.E[1])} × Eaux`, fmt(p.E[1], 3) + ' m'], [`E3 = ${fmt(p.cv.E[2])} × Eaux`, fmt(p.E[2], 3) + ' m'], ['E4', '∞']);
    const h = depths(p.E.slice(0, p.fam.layers - 1));
    lines.push(['Profundidades h', h.map((v, i) => `h${i + 1} = ${fmt(v, 3)} m`).join(' · ')]);
  }
  const top = om.list.slice(0, 10);
  $('om').innerHTML = `<h3 style="margin-top:4px;font-size:22px">${esc(lamTxt)}</h3>
    <p class="small" style="margin:0">Cruz de campo: ρaux = <b>${fmt(p.rhoAux, 4)} Ω·m</b>, Eaux = <b>${fmt(p.Eaux, 3)} m</b> · error medio cuadrático ${fmt(p.r.rms, 2)} %${esc(deg)}</p>
    <div class="lam">${lines.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <details><summary>Otras curvas cercanas (toca una para elegirla)</summary>
    <div class="scroll"><table><thead><tr><th>Lámina</th><th>Familia</th><th>Razón</th><th>Curva</th><th class="n">ρaux</th><th class="n">Eaux</th><th class="n">Error</th></tr></thead><tbody>
    ${top.map((r, i) => { const q = omPick(r); return `<tr class="alt" tabindex="0" data-k="${om.list.indexOf(r)}" aria-selected="${om.list.indexOf(r) === omSel}"><td>${q.fam.lam}</td><td>${esc(q.fam.id)}</td><td>${q.ratios.map(rTxt).join(' − ')}</td><td>${esc(q.cv.lb)}</td><td class="n">${fmt(q.rhoAux)}</td><td class="n">${fmt(q.Eaux)}</td><td class="n">${fmt(r.rms, 2)} %</td></tr>`; }).join('')}
    </tbody></table></div></details>`;
  return p;
}
$('om').addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (!tr) return; omSel = +tr.dataset.k; showFits(); });
$('om').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-k]')) { e.preventDefault(); e.target.click(); } });

$('b-ajustar').addEventListener('click', async () => {
  const c = cfg();
  let geoms, obs, idx;
  try {
    idx = validIdx();
    if (idx.length < 4) throw new Error('Se necesitan al menos 4 mediciones con lectura para 2 capas (6 para 3 capas, 8 para 4 capas).');
    geoms = idx.map(i => geom(rows[i], c)); obs = idx.map((i, k) => rhoA(rows[i], geoms[k], c));
    if (new Set(geoms.map(g => g.x)).size < 3) throw new Error('Se necesitan al menos 3 distancias distintas.');
  } catch (err) { msg(err.message, 'err'); return; }
  turns = PTCore.turningPoints(geoms.map(g => g.x), obs, TOL_TURN);
  await catReady;
  if (!CAT) { msg('No está disponible el set de curvas de Orellana-Mooney.', 'err'); return; }
  const cat = runCatalog(geoms, obs, c);
  // lista ordenada: primero las curvas con la cantidad de capas sugerida, después el resto
  om = { ...cat, obs, idx, list: cat.all.filter(r => cat.layersOf(r.ci) === cat.want).concat(cat.all.filter(r => cat.layersOf(r.ci) !== cat.want)) };
  omSel = 0;
  fits = null; showFits(); // el resultado de las láminas aparece de inmediato; el ajuste fino llega después
  const Ns = [2, 3, 4].filter(N => idx.length >= 2 * N);
  msg(`Buscando la curva más cercana con ${Ns.join(', ')} capas… (4 capas puede tardar unos segundos)`, 'info');
  $('b-ajustar').disabled = true;
  const t0 = performance.now();
  const out = await Promise.all(Ns.map(N => runFit(geoms, obs, N)));
  $('b-ajustar').disabled = false;
  const errs = out.filter(o => o.error);
  if (errs.length) { fits = null; msg('El ajuste fino falló: ' + errs.map(o => `${o.N} capas: ${o.error}`).join(' · '), 'err'); showFits(); return; }
  fits = { geoms, obs, idx };
  for (const o of out) fits[o.N] = o.f;
  sel = Ns.includes(turns.layers) ? turns.layers : Math.min(Math.max(...Ns), Math.max(2, turns.layers));
  msg(`Listo en ${fmt((performance.now() - t0) / 1000, 2)} s.`, 'info');
  showFits();
});

const nearestIn = (list, v) => list.reduce((b, x) => Math.abs(Math.log(x / v)) < Math.abs(Math.log(b / v)) ? x : b, list[0]);
function nearestK(f) { const K = (f.rho[1] - f.rho[0]) / (f.rho[1] + f.rho[0]); let best = KLIST[0]; for (const k of KLIST) if (Math.abs(k - K) < Math.abs(best - K)) best = k; return { K, best }; }
const depths = E => E.reduce((acc, e) => (acc.push((acc.length ? acc[acc.length - 1] : 0) + e), acc), []);
const ratioTxt = f => f.rho.map(r => fmt(r / f.rho[0], 2)).join(' − ');

// Principio de equivalencia: en curvas K la capa intermedia resistiva queda definida por T = ρ2·E2;
// en curvas H la capa intermedia conductora por S = E2/ρ2. Si un parámetro queda en el límite se informa.
function equivNote(f) {
  if (!f.atBound.some(Boolean) || f.rho.length < 3) return '';
  const t = PTCore.curveType(f.rho)[0];
  if (t === 'K') return `Principio de equivalencia: los datos fijan bien ρ2·E2 = ${fmt(f.rho[1] * f.h[1])} Ω·m² pero no ρ2 y E2 por separado.`;
  if (t === 'H') return `Principio de equivalencia: los datos fijan bien E2/ρ2 = ${fmt(f.h[1] / f.rho[1])} S pero no ρ2 y E2 por separado.`;
  return 'Algún parámetro quedó en el límite de búsqueda: los datos no lo determinan.';
}

function showFits() {
  const p = om ? showOM() : null;
  const card = n => {
    const f = fits && fits[n];
    if (!f) return `<div class="mod" aria-disabled="true"><h3>${n} capas</h3><p class="small">Se necesitan ${2 * n} o más mediciones.</p></div>`;
    const h = depths(f.h);
    const items = f.rho.map((r, i) => [`ρ${i + 1}`, fmt(r) + ' Ω·m']);
    f.h.forEach((e, i) => items.push([`E${i + 1} (h${i + 1})`, `${fmt(e)} m (${fmt(h[i])} m)`]));
    items.push([`E${n}`, '∞']);
    items.push(['Tipo', PTCore.curveType(f.rho)]);
    items.push(['Razón', ratioTxt(f)]);
    if (n === 3) { const nn = f.h[1] / f.h[0]; items.push(['Curva n = E2/E1', `${fmt(nn)} (patrón: ${fmt(nearestIn(N_STD, nn))})`]); }
    if (n === 4) items.push(['E2/E1 · E3/E1', `${fmt(f.h[1] / f.h[0])} · ${fmt(f.h[2] / f.h[0])}`]);
    items.push(['Cruz: ρaux · Eaux', `${fmt(f.rho[0])} Ω·m · ${fmt(f.h[0])} m`]);
    const warn = [equivNote(f)].filter(Boolean);
    if (f.deepBeyond) warn.push('La última interfaz está más profunda que la mayor distancia medida: esa capa no está bien resuelta.');
    const sug = turns && turns.layers === n ? '<span class="small" style="color:var(--acc)">sugerido por la curva</span>' : '';
    return `<div class="mod" role="button" tabindex="0" data-n="${n}" aria-pressed="${sel === n}"><h3><span>${n} capas ${sug}</span><span class="small">Error medio cuadrático</span></h3><div class="big">${fmt(f.rmsPct, 2)} %</div><dl>${items.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>${warn.map(w => `<p class="small" style="color:var(--acc);margin:8px 0 0">${w}</p>`).join('')}</div>`;
  };
  $('modelos').innerHTML = fits ? [2, 3, 4].map(card).join('') : '';
  $('fino').hidden = !fits;
  const f = fits && fits[sel];
  const tTxt = turns.turns.length
    ? `${turns.turns.length} cambio${turns.turns.length > 1 ? 's' : ''} de sentido (${turns.turns.map(t => `${t.kind} en ${fmt(t.x)} m`).join(', ')}) → terreno de <b>${turns.layers} capas</b>.`
    : 'Sin cambios de sentido → terreno de <b>2 capas</b>.';
  $('veredicto').innerHTML = tTxt;
  render(); drawPatron();
}
$('modelos').addEventListener('click', e => { const m = e.target.closest('.mod[data-n]'); if (!m) return; sel = +m.dataset.n; showFits(); });
$('modelos').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.mod[data-n]')) { e.preventDefault(); e.target.click(); } });

// ---------- Gráficos log-log en SVG ----------
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';
function logPlot(svg, xr, yr, xlab, ylab, draw) {
  const W = svg.clientWidth || 600, H = svg.clientHeight || 380, m = { l: 62, r: 14, t: 12, b: 46 };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const lx0 = Math.log10(xr[0]), lx1 = Math.log10(xr[1]), ly0 = Math.log10(yr[0]), ly1 = Math.log10(yr[1]);
  const X = x => m.l + (Math.log10(x) - lx0) / (lx1 - lx0) * (W - m.l - m.r);
  const Y = y => H - m.b - (Math.log10(y) - ly0) / (ly1 - ly0) * (H - m.t - m.b);
  const ticks = (a, b) => { const t = []; for (let e = Math.floor(Math.log10(a)); e <= Math.ceil(Math.log10(b)); e++) for (const k of [1, 2, 5]) { const v = k * 10 ** e; if (v >= a * 0.999 && v <= b * 1.001) t.push([v, k === 1]); } return t; };
  const line = css('--line'), mute = css('--mute');
  let s = `<defs><clipPath id="c-${svg.id}"><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}"/></clipPath></defs>`;
  for (const [v, maj] of ticks(xr[0], xr[1])) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${H - m.b}" stroke="${line}" stroke-width="${maj ? 1.2 : .5}"/><text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle" font-size="12" fill="${mute}">${fmt(v)}</text>`;
  for (const [v, maj] of ticks(yr[0], yr[1])) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${line}" stroke-width="${maj ? 1.2 : .5}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="${mute}">${fmt(v)}</text>`;
  s += `<text x="${(m.l + W - m.r) / 2}" y="${H - 8}" text-anchor="middle" font-size="13" fill="${mute}">${xlab}</text><text transform="translate(14 ${(m.t + H - m.b) / 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="${mute}">${ylab}</text>`;
  s += `<g clip-path="url(#c-${svg.id})">${draw(X, Y)}</g>`;
  svg.innerHTML = s;
}
const path = (pts, X, Y) => 'M' + pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join('L');
const logspace = (a, b, n) => [...Array(n + 1)].map((_, i) => a * (b / a) ** (i / n));

function drawMain() {
  const svg = $('g1'), c = cfg();
  let pts = [];
  try { pts = rows.filter(hasLect).map(r => { const g = geom(r, c); return [g.x, rhoA(r, g, c)]; }); } catch (e) { pts = []; }
  if (!pts.length) { svg.innerHTML = `<text x="20" y="40" fill="${css('--mute')}" font-size="14">El gráfico aparecerá al agregar mediciones.</text>`; return; }
  const curves = [];
  if (om) {
    const p = omPick(om.list[omSel]), xs = fits ? null : null;
    const lxs = om.lx, a0 = Math.min(...lxs) - 0.2, a1 = Math.max(...lxs) + 0.2;
    curves.push({ n: 'om', cp: [...Array(71)].map((_, i) => { const lx = a0 + (a1 - a0) * i / 70; return [10 ** lx, 10 ** (catF(om.tab, p.r.ci, lx - p.r.e) + p.r.m)]; }) });
  }
  if (fits) {
    const xs = fits.geoms.map(g => g.x);
    const l0 = c.m === 'S' ? (fits.geoms[0].AN - fits.geoms[0].AM) / 2 : 0; // MN/2 del primer punto (a fija)
    const xsC = logspace(Math.max(Math.min(...xs) / 1.5, l0 * 1.05), Math.max(...xs) * 1.5, 70);
    for (const n of [2, 3, 4]) {
      const f = fits[n]; if (!f || n !== sel) continue;
      curves.push({ n, cp: xsC.map(x => [x, PTCore.rhoApp(c.m === 'W' ? PTCore.geomWenner(x, 0) : PTCore.geomSchlumberger(x, l0), f.rho, f.h)]) });
    }
  }
  const allX = pts.map(p => p[0]).concat(curves.flatMap(cv => cv.cp.map(p => p[0])));
  const allY = pts.map(p => p[1]).concat(curves.flatMap(cv => cv.cp.map(p => p[1])));
  const xr = [Math.min(...allX) / 1.3, Math.max(...allX) * 1.3], yr = [Math.min(...allY) / 1.4, Math.max(...allY) * 1.4];
  const acc = css('--acc'), acc2 = css('--acc2'), ink = css('--ink');
  logPlot(svg, xr, yr, c.m === 'W' ? 'Separación a (m)' : 'L (m)', 'ρ aparente (Ω·m)', (X, Y) =>
    curves.sort((a, b) => (a.n === 'om') - (b.n === 'om')).map(cv => `<path d="${path(cv.cp, X, Y)}" fill="none" stroke="${cv.n === 'om' ? acc : acc2}" stroke-width="${cv.n === 'om' ? 3 : 1.5}" ${cv.n === 'om' ? '' : 'stroke-dasharray="6 5" opacity=".7"'}/>`).join('')
    + (turns ? turns.turns.map(t => `<circle cx="${X(t.x)}" cy="${Y(t.y)}" r="11" fill="none" stroke="${acc2}" stroke-width="2"/>`).join('') : '')
    + pts.map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="5" fill="${ink}"/>`).join(''));
}

// Hoja patrón: dibuja todas las curvas de la familia (lámina) elegida, con las mediciones desplazadas según la cruz de campo
function drawPatron() {
  const svg = $('g2'), c = cfg();
  const acc = css('--acc'), mute = css('--mute'), ink = css('--ink');
  if (!CAT) { svg.innerHTML = `<text x="20" y="40" fill="${mute}" font-size="14">Cargando el set de curvas de Orellana-Mooney…</text>`; return; }
  const p = om ? omPick(om.list[omSel]) : null;
  const tab = om ? om.tab : CAT.tab[c.m === 'S' || $('tabla-om').value === 'S' ? 'S' : 'W'];
  const famIdx = p ? p.cv.f : 0;
  const members = CAT.curves.map((cv, ci) => ({ cv, ci })).filter(o => o.cv.f === famIdx);
  const dataN = p ? om.lx.map((lx, i) => [lx - p.r.e, Math.log10(om.obs[i]) - p.r.m]) : [];
  const lxr = [Math.min(-1, ...dataN.map(d => d[0] - 0.3)), Math.max(2.6, ...dataN.map(d => d[0] + 0.3))];
  const xs = [...Array(81)].map((_, i) => lxr[0] + (lxr[1] - lxr[0]) * i / 80);
  const curves = members.map(o => ({ ...o, pts: xs.map(lx => [lx, catF(tab, o.ci, lx)]) }));
  const ys = curves.flatMap(v => v.pts.map(q => q[1])).concat(dataN.map(d => d[1])).filter(v => v > -2.2 && v < 2.2);
  const yr = [10 ** (Math.min(...ys) - 0.15), 10 ** (Math.max(...ys) + 0.15)];
  const famName = p ? (p.fam.id === 'Dos capas' ? 'Curvas de dos capas' : `${p.fam.id} · ${p.ratios.map(rTxt).join(' − ')}`) : 'Curvas de dos capas';
  $('hoja-titulo').textContent = `Lámina ${p ? p.fam.lam : 1} · ${famName}`;
  $('patron-nota').textContent = p
    ? `Curvas de la lámina recalculadas con la teoría (número de curva ${p.fam.layers === 4 ? 'E2-E3' : p.fam.layers === 3 ? 'n = E2/E1' : 'ρ2/ρ1'} en cada una). En rojo, la curva elegida (${p.cv.lb}); los puntos son tus mediciones desplazadas según la cruz de campo (ρaux = ${fmt(p.rhoAux)} Ω·m, Eaux = ${fmt(p.Eaux)} m).` + (om.key === 'W' ? ' Curvas calculadas para el arreglo Wenner.' : ' Curvas Schlumberger (MN ≪ AB), como las láminas impresas.')
    : 'Lámina 1 del set: curvas de dos capas. Al buscar, se muestra la lámina de la curva más cercana con tus mediciones encima.';
  logPlot(svg, [10 ** lxr[0], 10 ** lxr[1]], yr, (c.m === 'W' && om && om.key === 'W' ? 'a' : 'AB/2') + ' / Eaux', 'ρ / ρaux', (X, Y) => {
    let out = '';
    for (const v of curves) {
      const hi = p && v.ci === p.r.ci;
      const pts = v.pts.map(([lx, ly]) => [10 ** lx, 10 ** ly]);
      out += `<path d="${path(pts, X, Y)}" fill="none" stroke="${hi ? acc : mute}" stroke-width="${hi ? 3 : 1}" opacity="${hi ? 1 : .55}"/>`;
      const yEnd = v.pts[v.pts.length - 1][1];
      let k = 0; v.pts.forEach((q, i) => { if (Math.abs(q[1] - yEnd) > Math.abs(v.pts[k][1] - yEnd)) k = i; });
      if (k > 2 && k < v.pts.length - 3 && members.length <= 25) out += `<text x="${X(10 ** v.pts[k][0])}" y="${Y(10 ** v.pts[k][1]) - 4}" text-anchor="middle" font-size="10" fill="${hi ? acc : mute}">${esc(v.cv.lb.replace(/^[A-T]\. /, '').replace(/(\d)\.(\d)/g, '$1,$2'))}</text>`;
      else if (members.length > 25) { const [lx, ly] = v.pts[v.pts.length - 1]; out += `<text x="${X(10 ** lx) - 3}" y="${Y(10 ** ly) - 3}" text-anchor="end" font-size="10" fill="${hi ? acc : mute}">${esc(v.cv.lb.replace(/(\d)\.(\d)/g, '$1,$2'))}</text>`; }
    }
    out += dataN.map(([lx, ly]) => `<circle cx="${X(10 ** lx)}" cy="${Y(10 ** ly)}" r="5" fill="${ink}"/>`).join('');
    out += `<line x1="${X(1) - 22}" x2="${X(1) + 22}" y1="${Y(1)}" y2="${Y(1)}" stroke="${acc}" stroke-width="2"/><line x1="${X(1)}" x2="${X(1)}" y1="${Y(1) - 22}" y2="${Y(1) + 22}" stroke="${acc}" stroke-width="2"/>`;
    return out;
  });
}

$('b-copiar').addEventListener('click', async () => {
  const c = cfg();
  if (!fits && !om) { msg('Primero busca la curva de Orellana-Mooney.', 'err'); return; }
  const t = ['Método: ' + (c.m === 'W' ? 'Wenner' : 'Schlumberger'), 'Mediciones: ' + validIdx().length];
  if (turns) t.push(`Cambios de sentido: ${turns.turns.length} → ${turns.layers} capas sugeridas`);
  if (om) { const p = omPick(om.list[omSel]); t.push(`Curva de Orellana-Mooney: lámina ${p.fam.lam}, ${p.fam.id}, razón ${p.ratios.map(rTxt).join(' − ')}, curva ${p.cv.lb}; ρaux = ${fmt(p.rhoAux)} Ω·m, Eaux = ${fmt(p.Eaux)} m; error medio cuadrático ${fmt(p.r.rms, 2)} %`);
    t.push('  ' + p.rho.map((r, i) => `ρ${i + 1} = ${rTxt(p.cv.rho[i]) === '0' ? '≈0' : rTxt(p.cv.rho[i]) === '∞' ? '∞' : fmt(r) + ' Ω·m'}`).join(', ') + ' · ' + p.E.map((e, i) => `E${i + 1} = ${fmt(e)} m`).join(', ')); }
  for (const n of [2, 3, 4]) {
    const f = fits && fits[n]; if (!f) continue; const h = depths(f.h);
    t.push(`Modelo ${n} capas (tipo ${PTCore.curveType(f.rho)}, razón ${ratioTxt(f)}): ` + f.rho.map((r, i) => `ρ${i + 1}=${fmt(r)} Ω·m`).concat(f.h.map((e, i) => `E${i + 1}=${fmt(e)} m (h${i + 1}=${fmt(h[i])} m)`)).join(', ') + `; error medio cuadrático ${fmt(f.rmsPct, 2)} %`);
  }
  t.push('', `${c.m === 'W' ? 'a' : 'L'} (m)\tρ medida (Ω·m)\tρ curva patrón (Ω·m)`);
  om.lx.forEach((lx, i) => t.push(`${fmt(10 ** lx, 4)}\t${fmt(om.obs[i], 4)}\t${fmt(om.model[i], 4)}`));
  try { await navigator.clipboard.writeText(t.join('\n')); msg('Resultados copiados al portapapeles (se pueden pegar en Excel o Word).', 'info'); }
  catch { msg('El navegador no permitió copiar.', 'err'); }
});

// guardar la tabla en este navegador
function save() { try { localStorage.setItem('pt-p1', JSON.stringify({ rows, m: $('metodo').value, n: $('notacion').value, u: $('unidad').value, b: $('prof').value })); } catch {} }
try {
  const s = JSON.parse(localStorage.getItem('pt-p1') || 'null');
  if (s) {
    $('metodo').value = s.m; $('unidad').value = s.u; $('prof').value = s.b;
    if ([...$('notacion').options].some(o => o.value === s.n)) $('notacion').value = s.n;
    rows = Array.isArray(s.rows) ? s.rows.filter(r => r && r.d1 > 0 && (r.lect > 0 || r.lect === null)).map(r => ({ ...r, lect: r.lect > 0 ? r.lect : null })) : [];
  }
} catch {}
lastCfg = cfgKey();
const ro = new ResizeObserver(() => { drawMain(); drawPatron(); });
ro.observe($('g1')); ro.observe($('g2'));
$('b-ajustar').disabled = !CAT;
$('fino').hidden = true;
ui(); drawPatron();
catReady.then(drawPatron);

// ---------- Parte 2: resistividad equivalente de Burgsdorf-Yakobs ----------
let byRows = [{ rho: '', E: '' }, { rho: '', E: '' }];
const byNum = v => num(v);
function byRender() {
  let acc = 0;
  $('by-capas').tBodies[0].innerHTML = byRows.map((r, i) => {
    const last = i === byRows.length - 1, e = byNum(r.E);
    if (!last && e > 0) acc += e;
    const hTxt = last ? '∞' : e > 0 ? fmt(acc, 4) : '—';
    return `<tr><td>${i + 1}</td><td><input data-i="${i}" data-k="rho" inputmode="decimal" value="${esc(r.rho)}" aria-label="ρ de la capa ${i + 1}"></td><td>${last ? '∞' : `<input data-i="${i}" data-k="E" inputmode="decimal" value="${esc(r.E)}" aria-label="Espesor de la capa ${i + 1}">`}</td><td>${hTxt}</td></tr>`;
  }).join('');
  byCalc();
}
function byMsg(t, kind) { const m = $('by-msg'); m.className = 'msg ' + (t ? kind : ''); m.textContent = t || ''; }
function byCalc() {
  const forma = $('by-forma').value, barras = $('by-barras').value === 'si';
  $('by-lA').hidden = $('by-lB').hidden = forma !== 'AB'; $('by-lS').hidden = forma !== 'S'; $('by-lL').hidden = !barras;
  byMsg('');
  $('by-eq').textContent = '—'; $('by-pasos').innerHTML = '';
  const rho = byRows.map(r => byNum(r.rho)), E = byRows.slice(0, -1).map(r => byNum(r.E));
  const S = forma === 'AB' ? byNum($('by-A').value) * byNum($('by-B').value) : byNum($('by-S').value);
  const t = byNum($('by-t').value), L = barras ? byNum($('by-L').value) : 0;
  const filled = rho.every(v => isFinite(v)) && E.every(v => isFinite(v)) && isFinite(S) && isFinite(t) && (!barras || isFinite(L));
  bySave();
  if (!filled) { $('by-resumen').textContent = 'Completa las capas y la geometría de la puesta a tierra.'; return null; }
  if (barras && !(L > 0)) { byMsg('El largo de barra L debe ser positivo.', 'err'); return null; }
  if (!(t > 0)) { byMsg('La profundidad t debe ser positiva.', 'err'); return null; }
  const he = t + L;
  let R;
  try { R = BY.calc(rho, E, S, he); } catch (e) { byMsg(e.message, 'err'); $('by-resumen').textContent = 'No se puede calcular con estos datos.'; return null; }
  const f = (v, d = 4) => fmt(v, d);
  $('by-eq').textContent = `ρeq = ${f(R.rhoEq, 4)} Ω·m`;
  const deepest = R.rows.length > 1 ? R.rows[R.rows.length - 2].h : 0;
  $('by-resumen').textContent = `Suelo de ${rho.length} capa${rho.length > 1 ? 's' : ''}, S = ${f(S)} m², he = ${f(he)} m${barras ? ` (t = ${f(t)} + L = ${f(L)})` : ' (t)'}.` + (rho.length > 1 && he > deepest ? ' Los electrodos llegan más abajo que la última interfaz.' : '');
  const terms = R.rows.map(r => `(${f(r.F)} − ${f(r.i === 1 ? 0 : R.rows[r.i - 2].F)}) / ${f(r.rho)}`).join(' + ');
  const tTerms = R.rows.map(r => `\\dfrac{${kd(r.F)}-${kd(r.i === 1 ? 0 : R.rows[r.i - 2].F)}}{${kd(r.rho)}}`).join('+');
  const n = R.rows.length, U = '\\ \\text{m}';
  const steps = [
    [`r=\\sqrt{\\dfrac{S}{\\pi}}=\\sqrt{\\dfrac{${kd(S)}}{\\pi}}=\\mathbf{${kd(R.r)}}${U}`, `r = √(S/π) = √(${f(S)}/π) = ${f(R.r)} m`],
    [`r_0=\\sqrt{r^2-h_e^2}=\\sqrt{${kd(R.r)}^2-${kd(he)}^2}=\\mathbf{${kd(R.r0)}}${U}`, `r0 = √(r² − he²) = ${f(R.r0)} m`],
    [`q=\\sqrt{2\\,r\\,(r+h_e)}=\\sqrt{2\\cdot ${kd(R.r)}\\,(${kd(R.r)}+${kd(he)})}=\\mathbf{${kd(R.q)}}${U}`, `q = √(2·r·(r + he)) = ${f(R.q)} m`],
    [`v_i=\\sqrt{\\tfrac12\\left[q^2+h_i^2+r_0^2-\\sqrt{(q^2+h_i^2+r_0^2)^2-4q^2r_0^2}\\right]}`, 'vi = √(½[q² + hi² + r0² − √((q² + hi² + r0²)² − 4q²r0²)])'],
    [R.rows.map(r => `v_{${r.i}}\\,(h_{${r.i}}=${r.h === Infinity ? '\\infty' : kd(r.h)})=\\mathbf{${kd(r.v)}}`).join('\\qquad '), R.rows.map(r => `v${r.i} = ${f(r.v)}`).join(' · ')],
    [`F_i=\\sqrt{1-\\left(\\dfrac{v_i}{r_0}\\right)^2}\\qquad F_0=0\\qquad ` + R.rows.map(r => `F_{${r.i}}=\\mathbf{${kd(r.F)}}`).join('\\quad '), 'F0 = 0 · ' + R.rows.map(r => `F${r.i} = ${f(r.F)}`).join(' · ')],
    [`\\rho_{eq}=\\dfrac{F_{${n}}}{\\sum_{i=1}^{${n}}\\dfrac{F_i-F_{i-1}}{\\rho_i}}=\\dfrac{${kd(R.Fn)}}{${tTerms}}=\\mathbf{${kd(R.rhoEq)}}\\ \\Omega\\cdot\\text{m}`, `ρeq = ${f(R.Fn)} / [${terms}] = ${f(R.rhoEq)} Ω·m`],
  ];
  $('by-pasos').innerHTML = steps.map(([t, p]) => `<li><div class="fx">${tex(t, p, true)}</div></li>`).join('');
  return { R, S, t, L, he, rho, E };
}
$('by-capas').addEventListener('input', e => { const el = e.target; if (!el.dataset.k) return; byRows[+el.dataset.i][el.dataset.k] = el.value; byCalcSoon(); });
let byTimer = null;
function byCalcSoon() { clearTimeout(byTimer); byTimer = setTimeout(() => { // actualiza h sin perder el foco del campo
  let acc = 0; [...$('by-capas').tBodies[0].rows].forEach((tr, i) => { const last = i === byRows.length - 1, e = byNum(byRows[i].E); if (!last && e > 0) acc += e; tr.cells[3].textContent = last ? '∞' : e > 0 ? fmt(acc, 4) : '—'; });
  byCalc(); }, 150); }
['by-forma', 'by-A', 'by-B', 'by-S', 'by-t', 'by-barras', 'by-L'].forEach(id => $(id).addEventListener('input', byCalc));
$('by-mas').addEventListener('click', () => { byRows.splice(byRows.length - 1, 0, { rho: '', E: '' }); byRender(); });
$('by-menos').addEventListener('click', () => { if (byRows.length > 1) { byRows.splice(byRows.length - 2, 1); byRender(); } });
$('by-traer').addEventListener('click', () => {
  if (om) {
    const p = omPick(om.list[omSel]);
    const n = p.cv.rho.length, blanks = [];
    byRows = p.cv.rho.map((ratio, i) => {
      const extreme = ratio <= CAT.Z * 1.01 || ratio >= CAT.INF * 0.99;
      if (extreme) blanks.push(i + 1);
      return { rho: extreme ? '' : String(+(ratio * p.rhoAux).toPrecision(4)).replace('.', ','), E: i < n - 1 ? String(+p.E[i].toPrecision(4)).replace('.', ',') : '' };
    });
    $('by-origen').textContent = `Capas de la lámina ${p.fam.lam} · ${p.fam.id} · curva ${p.cv.lb} (Parte 1). Puedes editarlas.`;
    byRender();
    if (blanks.length) byMsg(`La curva patrón tiene la capa ${blanks.join(' y ')} con razón 0 o ∞, que no es un valor real de resistividad. Escribe un valor estimado (por ejemplo, el menor o mayor medido) para calcular ρeq.`, 'err');
  } else if (fits && fits[sel]) {
    const f = fits[sel];
    byRows = f.rho.map((r, i) => ({ rho: String(+r.toPrecision(4)).replace('.', ','), E: i < f.h.length ? String(+f.h[i].toPrecision(4)).replace('.', ',') : '' }));
    $('by-origen').textContent = `Capas del ajuste fino de ${sel} capas (Parte 1). Puedes editarlas.`;
    byRender();
  } else byMsg('Primero busca la curva en la Parte 1 (botón «Buscar curva de Orellana-Mooney»).', 'err');
});
$('by-copiar').addEventListener('click', async () => {
  const txt = [$('by-eq').textContent, $('by-resumen').textContent, ...[...$('by-pasos').children].map(li => li.textContent)].join('\n');
  try { await navigator.clipboard.writeText(txt); byMsg('Desarrollo copiado al portapapeles.', 'info'); } catch { byMsg('El navegador no permitió copiar.', 'err'); }
});
function bySave() { try { localStorage.setItem('pt-p2', JSON.stringify({ byRows, forma: $('by-forma').value, A: $('by-A').value, B: $('by-B').value, S: $('by-S').value, t: $('by-t').value, barras: $('by-barras').value, L: $('by-L').value })); } catch {} }
try {
  const s2 = JSON.parse(localStorage.getItem('pt-p2') || 'null');
  if (s2 && Array.isArray(s2.byRows) && s2.byRows.length) {
    byRows = s2.byRows.map(r => ({ rho: String(r.rho ?? ''), E: String(r.E ?? '') }));
    for (const k of ['forma', 'A', 'B', 'S', 't', 'barras', 'L']) if (typeof s2[k] === 'string') $('by-' + k).value = s2[k];
  }
} catch {}
byRender();

}
