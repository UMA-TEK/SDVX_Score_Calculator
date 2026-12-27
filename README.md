# SDVX_Score_Calculator
ボルテのリザルト画像からニア許容を計算するやつです

使う: https://uma-tek.github.io/SDVX_Score_Calculator/

SOUND VOLTEXのリザルト写真から曲名とノーツ数を読み取り、目標スコアに対するニア許容を計算するWebページです。アーケード版(∇)とPC版のリザルト画面に対応しています。

- 使うファイルは `index.html` と `ocr.js` です。同じ場所に置いて `index.html` をブラウザで開けば動きます。
- `ocr.js`(約10MB)は曲名の文字認識用で、最初の写真を選んだときに読み込みます。なくても許容の計算はできます。
- 写真は端末の中だけで処理し、外部への送信も保存もしません。
- 個人が作った非公式のツールです。

## 計算式

- 1ニアで失う点数 = 10,000,000 ÷ 総ノーツ数 ÷ 2
- ニア許容 = (10,000,000 − 目標スコア) ÷ 1ニアで失う点数(小数切り捨て)
- 1エラー = ニア2個ぶん

## 直すとき

`src/` の中を編集し、`node build.js` で `index.html` を作り直します。`ocr.js` も作り直すときは、先に `npm install` をします。

- `src/reader.js` 写真の読み取り
- `src/calc.js` 許容の計算
- `src/index.html` 画面
- `src/ocr-glue.js` 曲名の文字認識
- `src/model.json` 表の位置合わせと数字の見本データ

## 使っているソフトウェア

文字認識に [tesseract.js](https://github.com/naptha/tesseract.js)(Apache License 2.0)を使っています。詳しくは `THIRD_PARTY_LICENSES.txt` を見てください。
