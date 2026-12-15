const C = require('../src/core.js');
let fails = 0;
const check = (name, got, exp, tol) => {
  const e = Math.abs(got / exp - 1);
  const ok = e < tol;
  if (!ok) fails++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + ' got=' + got.toPrecision(8) + ' exp=' + exp.toPrecision(8) + ' relerr=' + e.toExponential(2));
};
// 1. Bessel: valores tabulados
check('J0(1)', C.besselJ(0, 1), 0.7651976865579666, 1e-12);
check('J0(10)', C.besselJ(0, 10), -0.2459357644513483, 1e-12);
check('J1(2.5)', C.besselJ(1, 2.5), 0.4970941024642741, 1e-12);
// 2. Suelo homogéneo: ρa = ρ
check('homogéneo Wenner', C.rhoApp(C.geomWenner(5, 0), [100, 100], [2]), 100, 1e-9);
// 3. Dos capas: Hankel vs serie de imágenes en W(r), amplio rango de r/h y K
for (const [r1, r2] of [[100, 10], [10, 100], [300, 60], [50, 5000], [1000, 1]]) {
  for (const r of [0.05, 0.5, 2, 10, 50, 300, 2000]) {
    check(`W 2capas ρ=${r1}/${r2} r/h=${r}`, C.W(r, [r1, r2], [1]), C.W2image(r, r1, r2, 1), 2e-6);
  }
}
// 4. Asíntotas: a << h → ρ1 ; a >> h → ρ2
check('asíntota a<<h', C.rhoApp(C.geomWenner(0.01, 0), [300, 30], [10]), 300, 1e-3);
check('asíntota a>>h', C.rhoApp(C.geomWenner(5000, 0), [300, 30], [1]), 30, 2e-3);
// 5. Tres capas: capa intermedia de igual resistividad que la 1 → equivale a 2 capas con h=h1+h2
for (const a of [0.5, 3, 20, 200]) {
  check(`3 capas degeneradas a=${a}`, C.rhoApp(C.geomWenner(a, 0), [200, 200, 20], [1, 2]), C.rhoApp(C.geomWenner(a, 0), [200, 20], [3]), 1e-6);
}
// 6. Schlumberger: notación n·a  ⇔  AB/2, MN/2 ; factor π n(n+1) a
const g1 = C.geomSchlumbergerNA(3, 2), g2 = C.geomSchlumberger(7, 1);
check('k Schlumberger n·a', g1.k, Math.PI * 3 * 4 * 2, 1e-12);
check('k Schlumberger L,l', g2.k, g1.k, 1e-12);
// 7. Wenner con b: b=0 → 2πa
check('k Wenner b=0', C.geomWenner(4, 0).k, 2 * Math.PI * 4, 1e-12);
// 8. Recuperar parámetros de datos sintéticos (sin ruido)
{
  const truth = { rho: [320, 45], h: [2.5] };
  const geoms = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 10, 15, 20, 30].map(a => C.geomWenner(a, 0));
  const obs = geoms.map(g => C.rhoApp(g, truth.rho, truth.h));
  const f = C.fit(geoms, obs, 2);
  check('fit2 ρ1', f.rho[0], 320, 1e-4); check('fit2 ρ2', f.rho[1], 45, 1e-4); check('fit2 h1', f.h[0], 2.5, 1e-4);
}
{
  const truth = { rho: [80, 600, 30], h: [1.2, 4] };
  const geoms = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 60, 80].map(n => C.geomSchlumbergerNA(n, 1));
  const obs = geoms.map(g => C.rhoApp(g, truth.rho, truth.h));
  const t0 = Date.now();
  const f = C.fit(geoms, obs, 3);
  console.log('tiempo ajuste 3 capas ms', Date.now() - t0, 'rms%', f.rmsPct, f.rho, f.h);
  check('fit3 ρ1', f.rho[0], 80, 2e-3); check('fit3 ρ2', f.rho[1], 600, 5e-2); check('fit3 ρ3', f.rho[2], 30, 2e-3);
  check('fit3 h1', f.h[0], 1.2, 2e-2);
}
{ // H-type
  const truth = { rho: [500, 40, 900], h: [2, 6] };
  const geoms = [0.6, 1, 1.5, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 60, 80].map(a => C.geomWenner(a, 0));
  const obs = geoms.map(g => C.rhoApp(g, truth.rho, truth.h));
  const f = C.fit(geoms, obs, 3);
  console.log('H', f.rmsPct, f.rho, f.h, C.curveType(f.rho));
  check('fitH ρ1', f.rho[0], 500, 1e-2); check('fitH ρ3', f.rho[2], 900, 5e-2);
}
{ // 4 capas HK
  const truth = { rho: [30, 6, 150, 30], h: [0.8, 2, 8] };
  const geoms = [0.6,0.8,1,1.3,1.6,2,2.5,3,4,5,6,8,10,13,16,20,25,30,40,50,60,80].map(L => C.geomSchlumberger(L, 0.25));
  const obs = geoms.map(g => C.rhoApp(g, truth.rho, truth.h));
  const t0 = Date.now(); const f = C.fit(geoms, obs, 4);
  console.log('4 capas ms', Date.now() - t0, f.rmsPct, f.rho, f.h, C.curveType(f.rho));
  if (f.rmsPct > 1) { fails++; console.log('FAIL fit4 rms'); }
  const tp = C.turningPoints(geoms.map(g => g.x), obs, 5); console.log('turns', JSON.stringify(tp));
  if (tp.layers !== 4) { fails++; console.log('FAIL turning points'); }
}
console.log(fails ? fails + ' FALLAS' : 'TODO OK');
