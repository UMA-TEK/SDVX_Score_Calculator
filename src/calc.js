/* ニア許容の計算。1エラー = ニア2個ぶん。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SdvxCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX = 10000000;
  const GRADES = [
    ['S', 9900000], ['AAA+', 9800000], ['AAA', 9700000], ['AA+', 9500000], ['AA', 9300000],
    ['A+', 9000000], ['A', 8700000], ['B', 7500000], ['C', 6500000],
  ];

  // 1ニアで失う点数。小数第4位以下は切り捨て(表示用)
  const perNear = total => Math.floor(MAX * 1000 / (total * 2)) / 1000;

  // 目標スコア以上を出せるニアの最大数。
  // (MAX - target) / (MAX / total / 2) を、端数の誤差が出ないよう整数の掛け算に直して計算する
  const allowance = (total, target) => Math.floor((MAX - target) * total * 2 / MAX);

  const score = (total, near, error) => Math.floor((MAX * total * 2 - MAX * (near + error * 2)) / (total * 2));

  const grade = s => (GRADES.find(g => s >= g[1]) || ['D'])[0];

  function plan(total, near, error, target) {
    const allow = allowance(total, target), used = near + error * 2;
    const nearLeft = allow - error * 2;                   // エラー数そのままで出せるニア数
    const errorLeft = Math.floor((allow - near) / 2);     // ニア数そのままで出せるエラー数
    return {
      allow, used, over: used - allow, reached: used <= allow,
      reduceNear: nearLeft < 0 ? null : Math.max(0, near - nearLeft), nearLeft,
      reduceError: errorLeft < 0 ? null : Math.max(0, error - errorLeft), errorLeft,
    };
  }
  return { MAX, GRADES, perNear, allowance, score, grade, plan };
});
