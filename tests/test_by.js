// Validación de Burgsdorf-Yakobs: casos límite.
const BY = require('../src/by.js');
let f = 0;
const ck = (n, g, e, t) => { const ok = Math.abs(g / e - 1) < t; if (!ok) f++; console.log((ok ? 'OK  ' : 'FAIL') + ' ' + n + ' ' + g.toPrecision(8) + ' vs ' + e.toPrecision(8)); };
ck('homogéneo 2 capas', BY.calc([150, 150], [3], 400, 0.6).rhoEq, 150, 1e-12);
ck('homogéneo 3 capas', BY.calc([80, 80, 80], [1, 4], 900, 3.1).rhoEq, 80, 1e-12);
ck('capa 1 muy delgada → ρ2', BY.calc([1000, 50], [1e-7], 400, 0.6).rhoEq, 50, 1e-6);
ck('capa 1 muy gruesa → ρ1', BY.calc([1000, 50], [1e7], 400, 0.6).rhoEq, 1000, 1e-6);
try { BY.calc([100, 50], [2], 10, 3); console.log('FAIL no lanzó con r ≤ he'); f++; } catch (e) { console.log('OK  lanza con r ≤ he'); }
console.log(f ? f + ' FALLAS' : 'TODO OK');
process.exit(f ? 1 : 0);
