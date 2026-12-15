# STP · Sistemas de puesta a tierra

Programa web para interpretar sondeos eléctricos verticales (SEV) y calcular la resistividad equivalente del terreno, pensado para la docencia y el diseño de mallas de puesta a tierra.

Se abre `index.html` en el navegador junto a `catalog.json` (por las restricciones de `fetch`, hay que servirlos por HTTP, por ejemplo con `python3 -m http.server`).

## Partes

1. **Mediciones de terreno (Wenner y Schlumberger)**
   - Plan de distancias hasta el ala de 100 m del RIC N°06 (Anexo 6.6), con separaciones según IEEE 81-2025 (7.4.6). En Schlumberger, MN = 1 m fijo (convención del curso) o aumentando con lecturas de empalme (7.3.3).
   - Esquema de las picas A, M, N, B (C1, P1, P2, C2) con las distancias de cada lectura.
   - Lectura en Ω (con factor geométrico) o en Ω·m. Wenner: IEEE 81-2025, ec. 1 y 2. Schlumberger: ec. 3, equivalente a ρ = π·R·a·n·(n+1).
   - Estado del sondeo en vivo: avance, ala alcanzada y si la curva se aplanó.
   - Búsqueda automática de la curva de **Orellana-Mooney** más cercana entre 1.526 curvas (66 láminas, 2, 3 y 4 capas), con lámina, familia, razón, número de curva y cruz de campo (ρaux, Eaux).
   - Ajuste fino continuo de 2 a 4 capas (Levenberg-Marquardt) como control.
2. **Resistividad equivalente (Burgsdorf-Yakobs)** con desarrollo paso a paso.

Próximas partes: diseño de la malla según IEEE 80, tensiones de paso y contacto, verificación RIC N°06.

## Estructura

| Ruta | Contenido |
|---|---|
| `src/core.js` | Modelo directo de suelo estratificado (transformada de Hankel, recurrencia de Pekeris), geometrías Wenner/Schlumberger, ajuste LM |
| `src/by.js` | Burgsdorf-Yakobs |
| `src/catalog_def.js` | Familias de Orellana-Mooney transcritas de las láminas |
| `src/app.html`, `src/app.js` | Interfaz |
| `tools/gen.js`, `tools/pack_catalog.js` | Generan `catalog.json` |
| `tools/build.js` | Arma `index.html` desde `src/` |
| `tests/` | Validaciones numéricas |

## Comandos

```bash
node tests/test.js          # motor: Bessel, serie de imágenes, asíntotas, ajuste
node tests/test_by.js       # Burgsdorf-Yakobs
node tools/gen.js S && node tools/gen.js W && node tools/pack_catalog.js   # regenera catalog.json (~30 s cada uno)
node tools/build.js         # regenera index.html
```

## Validación

- Modelo directo contra la solución analítica de 2 capas (serie de imágenes): error < 1e-9 en todo el rango probado.
- Curvas del catálogo superpuestas a la lámina impresa K-10: coinciden.
- Ejemplo K-10 · 1 − 5 − 0,65 · curva 3: el programa recupera ρaux = 35 Ω·m y Eaux = 0,36 m.

## Notas

- Láminas ausentes en el PDF de origen: 23 (K-21) y 36 (A-4, A-5). La A-13 está rotulada "1-20-∞", pero su marca de ρ2 está en 40; se usa 1-40-∞.
- Criterio de "curva aplanada": las 3 lecturas de mayor distancia difieren ≤ 10 % (criterio propio; IEEE 81-2025 no fija un porcentaje).
