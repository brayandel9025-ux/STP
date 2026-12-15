// Empaqueta cat_S.bin y cat_W.bin (generados por gen.js) en catalog.json.
const fs = require('fs'), D = require('../src/catalog_def.js');
const cs = D.curves(), fams = [], fi = {};
const curves = cs.map(c => {
  if (!(c.fam in fi)) { fi[c.fam] = fams.length; fams.push({ id: c.fam, lam: c.lam, layers: c.layers, ratios: c.ratios || null }); }
  return { f: fi[c.fam], lb: String(c.label).replace('Infinity', '∞'), rho: c.rho, E: c.E };
});
const enc = a => fs.readFileSync('cat_' + a + '.bin').toString('base64');
fs.writeFileSync('catalog.json', JSON.stringify({ source: 'Orellana y Mooney (1966), láminas transcritas del PDF del docente; curvas recalculadas con la teoría de capas horizontales', L0: -1.3, STEP: 0.04, NP: 116, SCALE: 3000, Z: D.Z, INF: D.INF, fams, curves, S: enc('S'), W: enc('W') }));
console.log(fams.length, 'familias', curves.length, 'curvas');
