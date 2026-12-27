/* SDVXリザルト写真の読み取り。外部通信なし・依存ライブラリなし。
   座標はすべて「1080x1920に正面化したゲーム画面」を基準にしている。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SdvxReader = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DIGIT_W = 17, DIGIT_H = 17, PITCH = 17.3, PAD = 2, SCALE = 2;
  const CELL_W = (DIGIT_W + PAD * 2) * SCALE, CELL_H = (DIGIT_H + PAD * 2) * SCALE;
  const REF_SCALE = 0.5;

  // cells: 左の表の列(一の位の右端x)、行(数字の上端y)、右の表の列、行
  const LAYOUTS = {
    arcade: {
      box: [30, 1126, 990, 1342],
      band: [30, 912, 990, 949],                 // 曲名の帯(見比べ用)
      title: [341, 915.5, 797, 945.5],
      masks: [[172, 1146, 268, 1169], [280, 1146, 377, 1169], [389, 1146, 485, 1169],
        [172, 1175, 268, 1198], [172, 1205, 268, 1228], [172, 1234, 268, 1257],
        [280, 1234, 377, 1257], [389, 1234, 485, 1257], [253, 1264, 350, 1287], [30, 1289, 520, 1342],
        ...[1136, 1165, 1195, 1224, 1253, 1282, 1312].flatMap(y => [[678, y, 774, y + 21], [784, y, 978, y + 21]])],
      cells: cells([255, 362.5, 471], [1150, 1179, 1209, 1238], 761, [1139, 1168, 1197, 1226, 1256, 1285, 1314]),
    },
    pc: {
      box: [20, 1210, 1010, 1456],
      band: [20, 997, 1010, 1032],
      title: [389, 1000.5, 915, 1028.5],
      masks: [[168, 1239, 262, 1262], [272, 1239, 367, 1262], [378, 1239, 472, 1262],
        [168, 1266, 262, 1289], [168, 1293, 262, 1316], [168, 1320, 262, 1343],
        [272, 1320, 367, 1343], [378, 1320, 472, 1343], [278, 1360, 380, 1385], [20, 1392, 485, 1456],
        [715, 1210, 1010, 1228], [20, 1210, 160, 1222],
        ...[1245, 1275, 1305, 1335, 1365, 1395, 1425].flatMap(y => [[616, y, 698, y + 21], [704, y, 990, y + 21]])],
      cells: cells([246, 352, 458], [1243, 1270, 1297, 1324], 692, [1248, 1278, 1308, 1338, 1368, 1398, 1428]),
    },
  };

  // S-CRITICAL表示のオン・オフで、同じ枠に入る項目が変わる。
  //   オン : 左 S-CRITICAL / CRITICAL / NEAR / ERROR   右 ERROR NEAR CRITICAL S-CRITICAL CRITICAL NEAR ERROR
  //   オフ : 左 CRITICAL / NEAR / ERROR / (空)         右 (空) ERROR NEAR CRITICAL NEAR ERROR (空)
  // オフのときのCRITICALは、オンのときのS-CRITICALと同じ枠なので chipS / longS / tsumamiS に入れる
  function cells(cols, rows, rx, rys) {
    const L = (c, r) => [cols[c], rows[r]], R = r => [rx, rys[r]];
    const list = o => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, digits: 4 }));
    const first = { chipS: L(0, 0), longS: L(1, 0), tsumamiS: L(2, 0), sCritical: R(3) };
    return {
      on: list({
        ...first, chipCritical: L(0, 1), chipNear: L(0, 2), chipError: L(0, 3), longError: L(1, 3), tsumamiError: L(2, 3),
        earlyError: R(0), earlyNear: R(1), earlyCritical: R(2), lateCritical: R(4), lateNear: R(5), lateError: R(6),
      }),
      off: list({
        ...first, chipNear: L(0, 1), chipError: L(0, 2), longError: L(1, 2), tsumamiError: L(2, 2),
        earlyError: R(1), earlyNear: R(2), lateNear: R(4), lateError: R(5),
      }),
      // 片方の表示のときにだけ数字が入る枠
      onlyOn: [L(0, 3), L(1, 3), L(2, 3), R(0), R(6)],
      onlyOff: [L(1, 2), L(2, 2)],
      always: [L(0, 0), R(3)],
    };
  }

  // 左右の表は同じ数を別の分け方で数えているので、合計が一致しなければ読み間違い
  const GROUPS = [
    [['chipS', 'longS', 'tsumamiS'], ['sCritical']],
    [['chipCritical'], ['earlyCritical', 'lateCritical']],
    [['chipNear'], ['earlyNear', 'lateNear']],
    [['chipError', 'longError', 'tsumamiError'], ['earlyError', 'lateError']],
  ];

  /* ---------- 画像の基本処理 ---------- */
  const image = (w, h, d) => ({ w, h, d: d || new Float32Array(w * h) });

  function half(im) {
    const w = im.w >> 1, h = im.h >> 1, o = image(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = 2 * y * im.w + 2 * x;
      o.d[y * w + x] = (im.d[i] + im.d[i + 1] + im.d[i + im.w] + im.d[i + im.w + 1]) / 4;
    }
    return o;
  }

  function sample(im, x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= im.w - 1 || y0 >= im.h - 1) return NaN;
    const a = x - x0, b = y - y0, i = y0 * im.w + x0, d = im.d;
    return (d[i] * (1 - a) + d[i + 1] * a) * (1 - b) + (d[i + im.w] * (1 - a) + d[i + im.w + 1] * a) * b;
  }

  function resize(im, scale) {
    let src = im, s = scale;
    while (s <= 0.5) { src = half(src); s *= 2; }
    const o = image(Math.floor(src.w * s), Math.floor(src.h * s));
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
      const v = sample(src, Math.min((x + 0.5) / s - 0.5, src.w - 1.001), Math.min((y + 0.5) / s - 0.5, src.h - 1.001));
      o.d[y * o.w + x] = v === v ? v : src.d[Math.min(src.h - 1, Math.floor(y / s)) * src.w + Math.min(src.w - 1, Math.floor(x / s))];
    }
    return o;
  }

  // 周囲の明るさのムラを打ち消す(局所的な平均と標準偏差で正規化)
  function normalize(im, r) {
    const { w, h, d } = im, W = w + 1;
    const s = new Float64Array(W * (h + 1)), q = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let a = 0, b = 0;
      for (let x = 0; x < w; x++) {
        const v = d[y * w + x] || 0; a += v; b += v * v;
        s[(y + 1) * W + x + 1] = s[y * W + x + 1] + a;
        q[(y + 1) * W + x + 1] = q[y * W + x + 1] + b;
      }
    }
    const o = image(w, h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = (x1 - x0) * (y1 - y0);
        const box = t => t[y1 * W + x1] - t[y0 * W + x1] - t[y1 * W + x0] + t[y0 * W + x0];
        const m = box(s) / n, v = Math.max(0, box(q) / n - m * m);
        o.d[y * w + x] = ((d[y * w + x] || 0) - m) / (Math.sqrt(v) + 6);
      }
    }
    return o;
  }

  /* ---------- 行列 ---------- */
  function mul(a, b) {
    const o = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
    return o;
  }
  function inv(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v * k);
  }
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      if (Math.abs(M[c][c]) < 1e-12) return null;
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  /* ---------- 表の位置合わせ ---------- */
  // 基準画像(正面から見た表)を、位置合わせに使う3段階の解像度で用意する
  function prepareLayout(key, ref) {
    const L = LAYOUTS[key], levels = [];
    let im = image(ref.w, ref.h, Float32Array.from(ref.d)), s = REF_SCALE;
    for (let l = 0; l < 3; l++) {
      const n = normalize(im, Math.round(40 * s)), pts = [];
      const cx = (L.box[0] + L.box[2]) / 2, cy = (L.box[1] + L.box[3]) / 2;
      const A = Array.from({ length: 8 }, () => new Float64Array(8));
      for (let y = 2; y < im.h - 2; y++) for (let x = 2; x < im.w - 2; x++) {
        const X = L.box[0] + (x + 0.5) / s, Y = L.box[1] + (y + 0.5) / s;
        if (L.masks.some(m => X > m[0] && X < m[2] && Y > m[1] && Y < m[3])) continue;
        const i = y * im.w + x, u = (X - cx) / 500, v = (Y - cy) / 500;
        const gx = (n.d[i + 1] - n.d[i - 1]) / 2 * s * 500, gy = (n.d[i + im.w] - n.d[i - im.w]) / 2 * s * 500;
        const k = -(gx * u + gy * v);
        pts.push({ i, X, Y, t: n.d[i], j: [gx * u, gx * v, gx, gy * u, gy * v, gy, k * u, k * v] });
      }
      for (const p of pts) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) A[a][b] += p.j[a] * p.j[b];
      // 最も粗い段階では遠近の歪みをほぼ固定し、平行移動・回転・拡大だけを合わせる
      for (let a = 0; a < 8; a++) A[a][a] *= l === 2 && a > 5 ? 20 : 1.001;
      levels.push({ s, w: im.w, h: im.h, pts, A: A.map(r => [...r]), norm: n });
      im = half(im); s /= 2;
    }
    const cx = (L.box[0] + L.box[2]) / 2, cy = (L.box[1] + L.box[3]) / 2;
    return { key, L, levels, N: [1 / 500, 0, -cx / 500, 0, 1 / 500, -cy / 500, 0, 0, 1] };
  }

  function warp(pyr, H, box, s, w, h) {
    // 写真側の縮尺に合う解像度を選び、縮小時のギザギザを防ぐ
    const X = (box[0] + box[2]) / 2, Y = (box[1] + box[3]) / 2;
    const at = (x, y) => { const k = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / k, (H[3] * x + H[4] * y + H[5]) / k]; };
    const p = at(X, Y), q = at(X + 1 / s, Y);
    let ratio = Math.hypot(q[0] - p[0], q[1] - p[1]), l = 0;
    while (ratio > 1.5 && l < pyr.length - 1) { ratio /= 2; l++; }
    const im = pyr[l], f = 1 / (1 << l), o = image(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = at(box[0] + (x + 0.5) / s, box[1] + (y + 0.5) / s);
      o.d[y * w + x] = sample(im, (a[0] + 0.5) * f - 0.5, (a[1] + 0.5) * f - 0.5);
    }
    return o;
  }

  function correlation(pts, n) {
    let a = 0, b = 0, c = 0, ma = 0, mb = 0;
    for (const p of pts) { ma += p.t; mb += n.d[p.i]; }
    ma /= pts.length; mb /= pts.length;
    for (const p of pts) { const t = p.t - ma, v = n.d[p.i] - mb; a += t * v; b += t * t; c += v * v; }
    return a / Math.sqrt(b * c + 1e-9);
  }

  function align(pyr, H, P, level, iterations) {
    const V = P.levels[level], Ni = inv(P.N);
    let best = { H, score: -1 };
    for (let it = 0; it <= iterations; it++) {
      const n = normalize(warp(pyr, H, P.L.box, V.s, V.w, V.h), Math.round(40 * V.s));
      const score = correlation(V.pts, n);
      if (score > best.score) best = { H, score };
      if (it === iterations || score < best.score - 0.15) break;
      const b = new Array(8).fill(0);
      for (const p of V.pts) {
        const e = Math.max(-1.5, Math.min(1.5, n.d[p.i] - p.t));
        for (let k = 0; k < 8; k++) b[k] += p.j[k] * e;
      }
      const d = solve(V.A, b);
      if (!d) break;
      const D = [1 + d[0], d[1], d[2], d[3], 1 + d[4], d[5], d[6], d[7], 1];
      H = mul(H, mul(Ni, mul(inv(D), P.N)));
      H = H.map(v => v / H[8]);
      if (Math.hypot(...d) < 2e-5) { iterations = it + 1; }
    }
    return best;
  }

  // 写真全体から、大きさ・傾き・位置を変えながら表らしい場所を探す
  function search(photo, layouts) {
    const f = 300 / Math.max(photo.w, photo.h), small = resize(photo, f), found = [];
    for (let sw = 0.45; sw < 1.6; sw *= 1.06) {
      const s = sw * small.w / 1080;            // 写真(縮小後)の1画面画素あたりの大きさ
      if (s < 0.065 || s > 0.32) continue;
      const n = normalize(small, Math.max(3, Math.round(40 * s)));
      for (const P of layouts) {
        const V = P.levels[2], [x0, y0, x1, y1] = P.L.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const step = Math.max(1, Math.floor(V.pts.length / 200)), pts = V.pts.filter((_, i) => i % step === 0);
        for (let deg = -10; deg <= 10; deg += 2) {
          const c = Math.cos(deg * Math.PI / 180) * s, q = Math.sin(deg * Math.PI / 180) * s;
          let mean = 0; for (const p of pts) mean += p.t; mean /= pts.length;
          const off = new Int32Array(pts.length), t = new Float32Array(pts.length);
          let l = 0, r = 0, u = 0, d = 0;
          pts.forEach((p, i) => {
            const X = p.X - cx, Y = p.Y - cy, dx = Math.round(c * X - q * Y), dy = Math.round(q * X + c * Y);
            off[i] = dy * n.w + dx; t[i] = p.t - mean;
            l = Math.min(l, dx); r = Math.max(r, dx); u = Math.min(u, dy); d = Math.max(d, dy);
          });
          for (let y = -u; y < n.h - d; y++) for (let x = -l; x < n.w - r; x += 2) {
            const o = y * n.w + x; let a = 0, b = 0;
            for (let i = 0; i < off.length; i++) { const v = n.d[o + off[i]]; a += v * t[i]; b += v * v; }
            const score = a / Math.sqrt(b + 1e-9);
            if (found.length < 400 || score > found.min) push(found, { score, P, x, y, c, q, cx, cy, s });
          }
        }
      }
    }
    found.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const m of found) {
      if (picked.length >= 40) break;
      if (picked.some(k => k.P === m.P && Math.hypot(k.x - m.x, k.y - m.y) < 3 && Math.abs(k.s / m.s - 1) < 0.05 && Math.abs(k.q - m.q) < 0.02 * m.s)) continue;
      picked.push(m);
    }
    return picked.map(m => ({
      P: m.P,
      H: [m.c, -m.q, m.x + 0.5 - m.c * m.cx + m.q * m.cy, m.q, m.c, m.y + 0.5 - m.q * m.cx - m.c * m.cy, 0, 0, f].map(v => v / f),
    }));
  }
  function push(list, item) {
    list.push(item);
    if (list.length >= 4000 || list.min === undefined) {
      list.sort((a, b) => b.score - a.score);
      if (list.length > 400) list.length = 400;
      list.min = list.length < 400 ? -1 : list[list.length - 1].score;
    }
  }

  /* ---------- 数字の判定 ---------- */
  function digitPatch(pyr, H, x, y) {
    return warp(pyr, H, [x - DIGIT_W - PAD, y - PAD, x + PAD, y + DIGIT_H + PAD], SCALE, CELL_W, CELL_H);
  }

  // 数字の型と見比べる。位置の小さなずれは吸収する
  function matchDigit(im, tpl) {
    const R = 3, w = CELL_W, h = CELL_H, out = new Float32Array(tpl.length).fill(-1);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      let n = 0, sum = 0, sq = 0;
      for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
        const v = im.d[(y + dy) * w + x + dx]; n++; sum += v; sq += v * v;
      }
      const sd = Math.sqrt(Math.max(sq - sum * sum / n, 1e-6));
      for (let k = 0; k < tpl.length; k++) {
        const t = tpl[k]; let a = 0;
        for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) a += t[y * w + x] * im.d[(y + dy) * w + x + dx];
        if (a / sd > out[k]) out[k] = a / sd;
      }
    }
    return out.slice(0, 10).map((v, d) => Math.max(v, out[d + 10]));
  }

  // ピンぼけ写真用に、ぼかした数字の型も用意する
  function blurTemplate(raw, sigma) {
    const w = CELL_W, h = CELL_H, r = Math.ceil(sigma * 2.5), k = [];
    for (let i = -r; i <= r; i++) k.push(Math.exp(-i * i / (2 * sigma * sigma)));
    const pass = (src, dx, dy) => src.map((_, i) => {
      const x = i % w, y = (i - x) / w; let a = 0, b = 0;
      for (let j = -r; j <= r; j++) {
        const X = Math.min(w - 1, Math.max(0, x + j * dx)), Y = Math.min(h - 1, Math.max(0, y + j * dy));
        a += k[j + r] * src[Y * w + X]; b += k[j + r];
      }
      return a / b;
    });
    return pass(pass(Float32Array.from(raw), 1, 0), 0, 1);
  }

  function prepareTemplate(raw) {
    const R = 3, w = CELL_W, h = CELL_H, o = new Float32Array(w * h);
    let n = 0, m = 0, q = 0;
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) { m += raw[y * w + x]; n++; }
    m /= n;
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) { const v = raw[y * w + x] - m; o[y * w + x] = v; q += v * v; }
    q = Math.sqrt(q);
    return o.map(v => v / q);
  }

  // 隣の桁のはみ出しを含まない、内側だけの明暗差
  function contrast(im) {
    const m = (PAD + 1) * SCALE, a = [];
    for (let y = m; y < im.h - m; y++) for (let x = m; x < im.w - m; x++) { const v = im.d[y * im.w + x]; if (v === v) a.push(v); }
    a.sort((x, y) => x - y);
    return a.length ? a[Math.floor(a.length * 0.95)] - a[Math.floor(a.length * 0.1)] : 0;
  }

  function readCell(pyr, H, cell, tpl) {
    const first = readCellAt(pyr, H, cell, tpl);
    if (first.quality >= 0.85) return first;
    // 位置合わせのわずかなずれで読みにくいときは、一の位が最もはっきり見える位置にずらして読み直す
    let best = null;
    for (const dy of [-1.5, 0, 1.5]) for (const dx of [-1.5, 0, 1.5]) {
      const m = Math.max(...matchDigit(digitPatch(pyr, H, cell.x + dx, cell.y + dy), tpl));
      if (!best || m > best.m) best = { m, dx, dy };
    }
    const again = readCellAt(pyr, H, { ...cell, x: cell.x + best.dx, y: cell.y + best.dy }, tpl);
    return again.quality > first.quality ? again : first;
  }

  function readCellAt(pyr, H, cell, tpl) {
    // 一の位は必ずあるので、その明暗差を基準に上の桁の有無を決める
    const slots = [];
    let unit = 0;
    for (let k = 0; k < cell.digits; k++) {
      const im = digitPatch(pyr, H, cell.x - PITCH * k, cell.y), c = contrast(im);
      if (k === 0) unit = c;
      const m = matchDigit(im, tpl), best = Math.max(...m);
      const blank = k > 0 && (c < unit * 0.25 || best < 0.6);
      if (blank) break;
      slots.push(m);
    }
    // 各桁の候補を組み合わせ、もっともらしい順に値を並べる
    let list = [{ value: 0, cost: 0 }];
    slots.forEach((m, k) => {
      const top = Array.from(m, (v, d) => ({ d, v })).sort((a, b) => b.v - a.v).slice(0, 3);
      const next = [];
      for (const e of list) for (const t of top) {
        if (k > 0 && k === slots.length - 1 && t.d === 0) continue;
        next.push({ value: e.value + t.d * 10 ** k, cost: e.cost + top[0].v - t.v });
      }
      list = next.sort((a, b) => a.cost - b.cost).slice(0, 6);
    });
    const quality = Math.min(...slots.map(m => Math.max(...m)));
    return { list, quality };
  }

  // S-CRITICAL表示がオンかどうかを、数字が入っている枠の位置から見分ける
  function isSCriticalOn(pyr, H, C, tpl) {
    const look = ([x, y]) => { const im = digitPatch(pyr, H, x, y); return { c: contrast(im), m: Math.max(...matchDigit(im, tpl)) }; };
    const base = Math.max(...C.always.map(p => look(p).c), 1);
    const filled = list => list.reduce((a, p) => { const v = look(p); return a + v.m * Math.min(1, v.c / base); }, 0) / list.length;
    return filled(C.onlyOn) >= filled(C.onlyOff);
  }

  // 左右の表の合計が一致する組み合わせのうち、見た目に最も近いものを選ぶ
  function reconcile(read) {
    const values = {};
    let consistent = true, corrected = false;
    for (const [left, right] of GROUPS) {
      if (!read[left[0]]) continue;      // S-CRITICAL表示がオフのときは左右のCRITICALの内訳がない
      const names = [...left, ...right];
      let best = null;
      const walk = (i, diff, cost, picked) => {
        if (best && cost >= best.cost) return;
        if (i === names.length) { if (diff === 0) best = { cost, picked: [...picked] }; return; }
        for (const c of read[names[i]].list) {
          picked.push(c.value);
          walk(i + 1, diff + (i < left.length ? c.value : -c.value), cost + c.cost, picked);
          picked.pop();
        }
      };
      walk(0, 0, 0, []);
      if (!best || best.cost > 0.35) { consistent = false; best = { cost: 0, picked: names.map(n => read[n].list[0].value) }; }
      if (best.cost > 0) corrected = true;
      names.forEach((n, i) => { values[n] = best.picked[i]; });
    }
    return { values, consistent, corrected };
  }

  /* ---------- 入口 ---------- */
  function b64(s) {
    if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(s, 'base64'));
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  }
  function createReader(model) {
    const layouts = Object.keys(LAYOUTS).filter(k => model.refs[k]).map(k => prepareLayout(k, { w: model.refs[k].w, h: model.refs[k].h, d: b64(model.refs[k].d) }));
    const tpl = {};
    for (const k in model.digits || {}) {
      const raw = model.digits[k].map(b64);
      tpl[k] = [...raw, ...raw.map(d => blurTemplate(d, 3.5))].map(prepareTemplate);
    }

    function locate(photo) {
      const pyr = [photo];
      while (Math.max(pyr[pyr.length - 1].w, pyr[pyr.length - 1].h) > 300) pyr.push(half(pyr[pyr.length - 1]));
      const rough = search(photo, layouts).map(c => ({ ...align(pyr, c.H, c.P, 2, 10), P: c.P }));
      rough.sort((a, b) => b.score - a.score);
      let best = null;
      for (const c of rough.slice(0, 8)) {
        const r = align(pyr, c.H, c.P, 1, 15);
        if (!best || r.score > best.score) best = { ...r, P: c.P };
        if (best.score > 0.9) break;
      }
      if (!best) return null;
      const fine = align(pyr, best.H, best.P, 0, 12);
      return { H: fine.H, score: fine.score, P: best.P, key: best.P.key, pyr };
    }

    // photo: { w, h, d: 明るさ(0-255)の配列 }
    function read(photo) {
      const loc = locate(photo);
      if (!loc || loc.score < 0.45) return { ok: false, score: loc ? loc.score : 0 };
      const cellsRead = {};
      const on = isSCriticalOn(loc.pyr, loc.H, loc.P.L.cells, tpl[loc.key]);
      for (const c of loc.P.L.cells[on ? 'on' : 'off']) cellsRead[c.name] = readCell(loc.pyr, loc.H, c, tpl[loc.key]);
      const quality = Math.min(...Object.values(cellsRead).map(c => c.quality));
      return { ok: true, sCriticalOn: on, layout: loc.key, score: loc.score, quality, H: loc.H, box: loc.P.L.box, band: loc.P.L.band, title: loc.P.L.title, ...reconcile(cellsRead) };
    }
    return { locate, read };
  }

  // 曲名の1行を、文字認識しやすい「白地に黒文字」の画像にして返す。写真に写っていなければ null
  function textImage(photo, H, box) {
    const S = 2, w = Math.round((box[2] - box[0]) * S), h = Math.round((box[3] - box[1]) * S), mx = 16, my = 12;
    const im = warp([photo, half(photo)], H, box, S, w, h);
    const seen = Array.from(im.d).filter(v => v === v).sort((a, b) => a - b);
    if (seen.length < w * h * 0.95) return null;
    const lo = seen[seen.length >> 1], hi = seen[seen.length - 1], span = hi - lo;
    if (span < 25) return null;
    const W = w + mx * 2, o = { w: W, h: h + my * 2, rgba: new Uint8ClampedArray(W * (h + my * 2) * 4).fill(255) };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = 255 - Math.max(0, Math.min(1, ((im.d[y * w + x] || 0) - lo - span * 0.1) / span * 1.2)) * 255;
      const i = ((y + my) * W + x + mx) * 4;
      o.rgba[i] = o.rgba[i + 1] = o.rgba[i + 2] = v;
    }
    return o;
  }

  function grayFromRgba(rgba, w, h) {
    const d = new Float32Array(w * h);
    for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
    return image(w, h, d);
  }

  return { createReader, grayFromRgba, textImage, _: { LAYOUTS, digitPatch, warp, half, resize, image, PITCH, CELL_W, CELL_H, REF_SCALE } };
});
