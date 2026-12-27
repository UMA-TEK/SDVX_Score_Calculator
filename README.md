# SDVX_Score_Calculator
ボルテのリザルト画像からニア許容を計算するやつです

AI製です

使う: https://uma-tek.github.io/SDVX_Score_Calculator/

SOUND VOLTEXのリザルト写真から曲名とノーツ数を読み取り、目標スコアに対するニア許容を計算するWebページです。コナステ版でも使えます

## 使い方

上のURLからページを開いて、「リザルト写真を選ぶ」から、ニア許容を知りたいリザルトの写真を入れてください。

「目標スコア」の欄の、
グレードの欄のプルダウンから、各スコアグレードをを選べます。
スコアの欄に直接目標スコアを入力することも可能です。

## 計算式

- 1ニアあたりの点数 = 10,000,000 ÷ 総ノーツ数 ÷ 2
- ニア許容 = (10,000,000 − 目標スコア) ÷ 1ニアで失う点数(小数切り捨て)
- 1エラー = ニア2個


## 直すとき
＊プログラムとかは全部AIにしてもらってるので、これ以降に書いてあることを質問されても私にはわかりません。私は何もしてないからです。ごめんね

`src/` の中を編集し、`node build.js` で `index.html` を作り直します。`ocr.js` も作り直すときは、先に `npm install` をします。

- `src/reader.js` 写真の読み取り
- `src/calc.js` 許容の計算
- `src/index.html` 画面
- `src/ocr-glue.js` 曲名の文字認識
- `src/model.json` 表の位置合わせと数字の見本データ

## 使っているソフトウェア

文字認識に [tesseract.js](https://github.com/naptha/tesseract.js)(Apache License 2.0)を使っています。詳しくは `THIRD_PARTY_LICENSES.txt` を見てください。
