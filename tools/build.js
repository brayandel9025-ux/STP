// Arma index.html (página única) a partir de src/: inserta core.js, by.js y app.js en app.html.
const fs = require('fs'), path = require('path');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const html = src('app.html').replace('/*CORE*/', src('core.js')).replace('/*BY*/', src('by.js')).replace('/*APP*/', src('app.js'));
for (const tag of ['/*CORE*/', '/*BY*/', '/*APP*/']) if (html.includes(tag)) throw new Error('quedó sin reemplazar ' + tag);
fs.writeFileSync(path.join(__dirname, '..', 'index.html'), html);
console.log('index.html generado');
