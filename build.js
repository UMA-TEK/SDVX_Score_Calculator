// src/ の部品から index.html と ocr.js を作る。
//   node build.js         index.html だけ作り直す
//   npm install をしたあとなら ocr.js(曲名の文字認識)も作り直す
const fs = require('fs'), path = require('path');
const at = (...p) => path.join(__dirname, ...p);
const read = f => fs.readFileSync(at('src', f), 'utf8');

fs.writeFileSync(at('index.html'), read('index.html')
  .replace('/*READER*/', () => read('reader.js'))
  .replace('/*CALC*/', () => read('calc.js'))
  .replace('/*MODEL*/', () => read('model.json')));

if (fs.existsSync(at('node_modules', 'tesseract.js'))) {
  const script = f => fs.readFileSync(at('node_modules', f), 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '');
  const data = l => fs.readFileSync(at('node_modules', '@tesseract.js-data', l, '4.0.0_best_int', l + '.traineddata.gz')).toString('base64');
  const assets = {
    worker: script('tesseract.js/dist/worker.min.js'),
    core: script('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
    eng: data('eng'), jpn: data('jpn'),
  };
  // tesseract.js 7.0.0 は言語データを直接渡すと言語名の代わりにデータ本体を使ってしまうので、その1か所を直す
  const bug = '"string"==typeof t?t:t.data})).join("+")';
  if (assets.worker.split(bug).length !== 2) throw new Error('tesseract.js の中身が変わっています。この修正が必要か確認してください');
  assets.worker = assets.worker.replace(bug, '"string"==typeof t?t:t.code})).join("+")');
  fs.writeFileSync(at('ocr.js'), script('tesseract.js/dist/tesseract.min.js') +
    '\n;window.SdvxOcrAssets=' + JSON.stringify(assets) + ';\n' + read('ocr-glue.js'));
}
