// src/ の部品を1つの index.html にまとめる: node build.js
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
fs.writeFileSync(path.join(__dirname, 'index.html'), read('index.html')
  .replace('/*READER*/', () => read('reader.js'))
  .replace('/*CALC*/', () => read('calc.js'))
  .replace('/*MODEL*/', () => read('model.json')));
