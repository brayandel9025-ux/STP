const C = require('../src/core.js'), D = require('../src/catalog_def.js');
const arr = process.argv[2]; // 'S' o 'W'
const L0 = -1.3, STEP = 0.04, NP = 116, SCALE = 3000;
const cs = D.curves();
const buf = new Int16Array(cs.length * NP);
const t0 = Date.now();
cs.forEach((c, k) => {
  for (let i = 0; i < NP; i++) {
    const u = 10 ** (L0 + i * STEP);
    const g = arr === 'W' ? C.geomWenner(u, 0) : C.geomSchlumberger(u, u * 0.005);
    const v = Math.log10(C.rhoApp(g, c.rho, c.E));
    if (!isFinite(v)) throw new Error('no finito ' + c.fam + ' ' + c.label + ' u=' + u);
    const q = Math.round(v * SCALE);
    if (Math.abs(q) > 32767) throw new Error('fuera de rango int16 ' + c.fam + ' ' + v);
    buf[k * NP + i] = q;
  }
});
require('fs').writeFileSync('cat_' + arr + '.bin', Buffer.from(buf.buffer));
console.log(arr, cs.length, 'curvas', (Date.now() - t0) / 1000, 's');
