/* 曲名の文字認識。tesseract.jsと日本語・英語データをこのファイルに同梱しているので、外部とは通信しない。 */
(function () {
  'use strict';
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const script = s => URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
  window.SdvxOcr = {
    async create() {
      const A = window.SdvxOcrAssets;
      const worker = await Tesseract.createWorker(
        [{ code: 'eng', data: bytes(A.eng) }, { code: 'jpn', data: bytes(A.jpn) }], 1,
        // 認識エンジン本体(core)を先に実行しておくと、外部から取りに行かずにそれが使われる
        { workerPath: script(A.core + '\n;' + A.worker), workerBlobURL: false, cacheMethod: 'none' });
      delete window.SdvxOcrAssets;
      await worker.setParameters({ tessedit_pageseg_mode: '7' });   // 1行の文字として読む
      return async image => (await worker.recognize(image)).data.text;
    },
  };
})();
