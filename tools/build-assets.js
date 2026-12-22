// CC0 の素材（Kenney の GLB）を、小さく詰めて js/asset-data.js に埋め込む
// 使い方: node tools/build-assets.js
// - 形はノードの位置・回転・大きさをかけて 1 つにまとめる（材質ごとの色は頂点の色にする）
// - 色見本の画像（colormap.png）を使う素材は、頂点ごとに画像の色を読んで頂点の色に焼き込む（画像はゲームに入れない）
// - 法線は入れない（ゲーム側は flatShading で面の向きから明るさを決める）
// - index.html を開くだけで動くよう、GLB を読み込むのではなく JS に数値として埋め込む
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'js', 'asset-data.js');
const BA = path.join(ROOT, '..', '..', 'blender_assets');
const CASTLE = path.join(BA, 'kenney-castle-kit', 'kit', 'Models', 'GLB format');
const NATURE = path.join(BA, 'kenney-nature-kit', 'kit', 'Models', 'GLTF format');
const TOWN = path.join(BA, 'kenney-fantasy-town-kit', 'kit', 'Models', 'GLB format');
const PIRATE = path.join(BA, 'kenney-pirate-kit', 'kit', 'Models', 'GLB format');

// ---- 色の調整（素材そのままの色だと明るすぎる・青緑すぎるので、このゲームの色に寄せる） ----
function rgb2hsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hsl2rgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
const RECOLOR = {
  // 城: 肌色〜砂色の石を、少し暖かい灰色の石にする。木はそのまま。青い屋根は深い青に
  stone(c) {
    let [h, s, l] = rgb2hsl(...c);
    const deg = h * 360;
    if (deg > 15 && deg < 50 && l > 0.55) { s *= 0.22; l = 0.5 + (l - 0.55) * 0.6; }
    else if (deg > 200 && deg < 260) { s *= 0.7; l *= 0.8; }
    else if (deg >= 8 && deg <= 40 && s > 0.35) { s *= 0.55; l *= 0.72; } // 明るいオレンジの木を落ち着いた茶色に
    return hsl2rgb(h, s, l);
  },
  // 自然: 青緑の葉を緑に、明るすぎる岩を少し暗く
  // 自然: 青緑の葉と草を緑に、木の皮を茶色に（材質の名前で見分ける）
  nature(c, mat) {
    let [h, s, l] = rgb2hsl(...c);
    const n = (mat || '').toLowerCase();
    if (/leaf|grass|plant/.test(n)) { h = 0.25 + (h - 0.48) * 0.25; s = Math.min(0.62, s * 0.75); l = l * 0.72; }
    else if (/stone|rock/.test(n)) { s *= 0.2; l *= 0.78; }
    else if (/wood|bark|trunk/.test(n)) { h = 0.07; s *= 0.55; l *= 0.62; }
    else if (/dirt/.test(n)) { h = 0.08; s *= 0.45; l *= 0.72; }
    return hsl2rgb(h, s, l);
  },
  // 岩: 「土」の材質も灰色の岩にする。上にのった草は苔の緑
  rock(c, mat) {
    let [h, s, l] = rgb2hsl(...c);
    const n = (mat || '').toLowerCase();
    if (/grass|leaf/.test(n)) { h = 0.24; s = 0.36; l = 0.38; }
    else if (/dirt|stone|rock/.test(n)) { h = 0.09; s = 0.07; l = 0.5 + (l - 0.6) * 0.5; }
    return hsl2rgb(h, s, l);
  },
  // 町: 青緑の屋根を赤茶に。そのほかは城と同じ
  town(c) {
    let [h, s, l] = rgb2hsl(...c);
    const deg = h * 360;
    if (deg > 140 && deg < 185 && s > 0.3) { h = 0.03; s = 0.5; l = Math.min(0.5, l * 0.85); return hsl2rgb(h, s, l); }
    if (deg > 200 && deg < 290 && s < 0.6) { h = 0.09; s = 0.07; l = Math.min(0.72, l * 0.95); return hsl2rgb(h, s, l); } // 青紫の石を暖かい灰色に
    return RECOLOR.stone(c);
  },
  none(c) { return c; },
};

// ---- 使う素材の一覧（名前 → ファイル・色の調整） ----
const LIST = {
  // 城（Kenney Castle Kit）
  wall: [CASTLE, 'wall.glb', 'stone'],
  wallHalf: [CASTLE, 'wall-half.glb', 'stone'],
  wallCorner: [CASTLE, 'wall-corner.glb', 'stone'],
  wallPillar: [CASTLE, 'wall-pillar.glb', 'stone'],
  gate: [CASTLE, 'gate.glb', 'stone'],
  wallDoorway: [CASTLE, 'wall-doorway.glb', 'stone'],
  towerBase: [CASTLE, 'tower-square-base.glb', 'stone'],
  towerMid: [CASTLE, 'tower-square-mid.glb', 'stone'],
  towerMidWindows: [CASTLE, 'tower-square-mid-windows.glb', 'stone'],
  towerTop: [CASTLE, 'tower-square-top.glb', 'stone'],
  towerRoof: [CASTLE, 'tower-square-top-roof.glb', 'stone'],
  hexTopWood: [CASTLE, 'tower-hexagon-top-wood.glb', 'stone'],
  ballista: [CASTLE, 'siege-ballista.glb', 'stone', { skip: ['arrow'] }],
  ballistaBolt: [CASTLE, 'siege-ballista.glb', 'stone', { only: ['arrow'] }],
  catapult: [CASTLE, 'siege-catapult.glb', 'stone', { skip: ['catapult'] }],
  catapultArm: [CASTLE, 'siege-catapult.glb', 'stone', { only: ['catapult'] }],
  flagBanner: [CASTLE, 'flag-banner-long.glb', 'stone'],
  flag: [CASTLE, 'flag.glb', 'stone'],
  flagPennant: [CASTLE, 'flag-pennant.glb', 'stone'],
  // 自然（Kenney Nature Kit）
  pineA: [NATURE, 'tree_pineRoundA.glb', 'nature'],
  pineB: [NATURE, 'tree_pineRoundD.glb', 'nature'],
  pineC: [NATURE, 'tree_pineDefaultA.glb', 'nature'],
  pineD: [NATURE, 'tree_pineDefaultB.glb', 'nature'],
  pineTall: [NATURE, 'tree_pineTallA.glb', 'nature'],
  pineRound: [NATURE, 'tree_pineRoundC.glb', 'nature'],
  treeOak: [NATURE, 'tree_oak.glb', 'nature'],
  treeDefault: [NATURE, 'tree_default.glb', 'nature'],
  treeDetailed: [NATURE, 'tree_detailed.glb', 'nature'],
  rockLargeA: [NATURE, 'rock_largeA.glb', 'rock'],
  rockLargeC: [NATURE, 'rock_largeC.glb', 'rock'],
  rockLargeE: [NATURE, 'rock_largeE.glb', 'rock'],
  rockTallA: [NATURE, 'rock_tallA.glb', 'rock'],
  rockTallE: [NATURE, 'rock_tallE.glb', 'rock'],
  rockSmallA: [NATURE, 'rock_smallA.glb', 'rock'],
  rockSmallC: [NATURE, 'rock_smallC.glb', 'rock'],
  rockFlat: [NATURE, 'rock_smallFlatA.glb', 'rock'],
  cliffRock: [NATURE, 'cliff_block_rock.glb', 'rock'],
  cliffRockHalf: [NATURE, 'cliff_blockHalf_rock.glb', 'rock'],
  cliffTop: [NATURE, 'cliff_top_rock.glb', 'rock'],
  grass: [NATURE, 'grass.glb', 'nature'],
  grassLarge: [NATURE, 'grass_large.glb', 'nature'],
  bush: [NATURE, 'plant_bush.glb', 'nature'],
  bushLarge: [NATURE, 'plant_bushLarge.glb', 'nature'],
  logPile: [NATURE, 'log_stackLarge.glb', 'nature'],
  stump: [NATURE, 'stump_round.glb', 'nature'],
  fenceN: [NATURE, 'fence_simple.glb', 'nature'],
  // 町（Kenney Fantasy Town Kit）: 家・荷車・柵
  hWall: [TOWN, 'wall.glb', 'town'],
  hWallDoor: [TOWN, 'wall-door.glb', 'town'],
  hWallWindow: [TOWN, 'wall-window-shutters.glb', 'town'],
  hWallCorner: [TOWN, 'wall-corner.glb', 'town'],
  hRoof: [TOWN, 'roof-gable.glb', 'town'],
  hRoofEnd: [TOWN, 'roof-gable-end.glb', 'town'],
  hRoofTop: [TOWN, 'roof-gable-top.glb', 'town'],
  hChimney: [TOWN, 'chimney.glb', 'town'],
  cart: [TOWN, 'cart.glb', 'town'],
  fence: [TOWN, 'fence.glb', 'town'],
  lantern: [TOWN, 'lantern.glb', 'town'],
  stall: [TOWN, 'stall-red.glb', 'town'],
  bannerRed: [TOWN, 'banner-red.glb', 'town'],
  // 城下町（⑤）の家: 1 階は石、2 階から上は木組み
  tWinStone: [TOWN, 'wall-window-stone.glb', 'town'],
  tWood: [TOWN, 'wall-wood.glb', 'town'],
  tWoodWin: [TOWN, 'wall-wood-window-shutters.glb', 'town'],
  tWoodCross: [TOWN, 'wall-wood-detail-cross.glb', 'town'],
  tWoodCorner: [TOWN, 'wall-wood-corner.glb', 'town'],
  tDoorRound: [TOWN, 'wall-doorway-round.glb', 'town'],
  stallGreen: [TOWN, 'stall-green.glb', 'town'],
  fountain: [TOWN, 'fountain-round.glb', 'town'],
  hedge: [TOWN, 'hedge.glb', 'town'],
  roofFlat: [TOWN, 'roof-flat.glb', 'town'],
  planks: [TOWN, 'planks.glb', 'town'],
  balconyFence: [TOWN, 'balcony-wall-fence.glb', 'town'],
  // 城（ゴール）
  hexBase: [CASTLE, 'tower-hexagon-base.glb', 'stone'],
  hexMid: [CASTLE, 'tower-hexagon-mid.glb', 'stone'],
  hexRoof: [CASTLE, 'tower-hexagon-roof.glb', 'stone'],
  towerRoofHigh: [CASTLE, 'tower-square-top-roof-high.glb', 'stone'],
  castleDoor: [CASTLE, 'door.glb', 'stone'],
  // 城下町の木箱・樽（Pirate Kit）
  crate: [PIRATE, 'crate.glb'],
  crateBottles: [PIRATE, 'crate-bottles.glb'],
  barrel: [PIRATE, 'barrel.glb'],
  metalGate: [CASTLE, 'metal-gate.glb', 'stone'],
};

// ---- PNG を読む（8bit・インターレースなし。パレット・RGB・RGBA） ----
function readPng(file) {
  const b = fs.readFileSync(file);
  let p = 8, w = 0, h = 0, depth = 0, ct = 0, pal = null, trns = null; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.slice(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; }
    else if (type === 'PLTE') pal = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  if (depth !== 8) throw new Error('8bit 以外の PNG は未対応: ' + file);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch, out = Buffer.alloc(w * h * ch);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[y * stride + x - ch] : 0, up = y > 0 ? out[(y - 1) * stride + x] : 0, ul = y > 0 && x >= ch ? out[(y - 1) * stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - ul, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - ul); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : ul; }
      out[y * stride + x] = v & 255;
    }
  }
  return {
    w, h,
    get(u, v) {
      const x = Math.max(0, Math.min(w - 1, Math.floor(((u % 1) + 1) % 1 * w))), y = Math.max(0, Math.min(h - 1, Math.floor(((v % 1) + 1) % 1 * h)));
      const i = (y * w + x) * ch;
      if (ct === 3) { const k = out[i]; return [pal[k * 3] / 255, pal[k * 3 + 1] / 255, pal[k * 3 + 2] / 255]; }
      if (ct === 0 || ct === 4) return [out[i] / 255, out[i] / 255, out[i] / 255];
      return [out[i] / 255, out[i + 1] / 255, out[i + 2] / 255];
    },
  };
}

// ---- GLB を読み、ノードの変換をかけて 1 つの三角形の集まりにする ----
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function trs(n) {
  if (n.matrix) return n.matrix.slice();
  const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], (2 * (x * y + z * w)) * s[0], (2 * (x * z - y * w)) * s[0], 0,
    (2 * (x * y - z * w)) * s[1], (1 - 2 * (x * x + z * z)) * s[1], (2 * (y * z + x * w)) * s[1], 0,
    (2 * (x * z + y * w)) * s[2], (2 * (y * z - x * w)) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
function load(dir, file, recolor, sel) {
  sel = sel || {};
  const full = path.join(dir, file);
  const b = fs.readFileSync(full);
  const jl = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + jl).toString());
  const bin = b.slice(20 + jl + 8);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
  const acc = (i) => {
    const a = j.accessors[i], bv = j.bufferViews[a.bufferView], T = COMP[a.componentType], n = NUM[a.type];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
    const out = new Float32Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[get[a.componentType]](off + k * stride + c * T.BYTES_PER_ELEMENT, true);
    return out;
  };
  // 色見本の画像（外部ファイル）
  let tex = null;
  (j.images || []).forEach((im) => { if (im.uri) tex = readPng(path.join(dir, decodeURI(im.uri))); });
  const pos = [], col = [];
  let pivot = null;
  const rc = RECOLOR[recolor] || RECOLOR.none;
  // sel.skip の名前のノードは入れない。sel.only があれば、その名前のノードの中だけ入れる（動かす部品を分けるため）
  function walk(ni, parent, inOnly) {
    const n = j.nodes[ni], m = mul(parent, trs(n));
    if (sel.skip && sel.skip.includes(n.name)) return;
    if (sel.only && sel.only.includes(n.name)) { inOnly = true; pivot = [m[12], m[13], m[14]]; }
    if (n.mesh != null && (!sel.only || inOnly)) j.meshes[n.mesh].primitives.forEach((pr) => {
      if (pr.mode != null && pr.mode !== 4) return;
      const P = acc(pr.attributes.POSITION), UV = pr.attributes.TEXCOORD_0 != null ? acc(pr.attributes.TEXCOORD_0) : null;
      const mat = (j.materials || [])[pr.material] || {}, pbr = mat.pbrMetallicRoughness || {};
      const base = pbr.baseColorFactor || [1, 1, 1, 1], useTex = !!(pbr.baseColorTexture && tex && UV);
      const idx = pr.indices != null ? acc(pr.indices) : Array.from({ length: P.length / 3 }, (_, i) => i);
      for (let t = 0; t < idx.length; t++) {
        const v = idx[t], x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        let c = useTex ? tex.get(UV[v * 2], UV[v * 2 + 1]) : [base[0], base[1], base[2]];
        if (useTex) c = [c[0] * base[0], c[1] * base[1], c[2] * base[2]];
        c = rc(c, mat.name);
        col.push(c[0], c[1], c[2]);
      }
    });
    (n.children || []).forEach((c) => walk(c, m, inOnly));
  }
  (j.scenes[j.scene || 0].nodes).forEach((ni) => walk(ni, ident(), false));
  return { pos, col, pivot };
}

// ---- 詰める: 位置は 16bit（箱の範囲で正規化）、色は 8bit（sRGB のまま） ----
const out = {};
let total = 0;
for (const [name, [dir, file, rc, sel]] of Object.entries(LIST)) {
  const full = path.join(dir, file);
  if (!fs.existsSync(full)) { console.warn('見つからない: ' + file); continue; }
  const { pos, col, pivot } = load(dir, file, rc, sel);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const q = new Uint16Array(pos.length), c = new Uint8Array(col.length);
  for (let i = 0; i < pos.length; i++) { const k = i % 3, span = mx[k] - mn[k] || 1; q[i] = Math.round(((pos[i] - mn[k]) / span) * 65535); }
  for (let i = 0; i < col.length; i++) c[i] = Math.max(0, Math.min(255, Math.round(col[i] * 255)));
  out[name] = { n: pos.length / 3, min: mn.map((v) => +v.toFixed(5)), max: mx.map((v) => +v.toFixed(5)), pivot: pivot && pivot.map((v) => +v.toFixed(5)), p: Buffer.from(q.buffer).toString('base64'), c: Buffer.from(c).toString('base64') };
  total += out[name].p.length + out[name].c.length;
  console.log(name.padEnd(16), String(pos.length / 9).padStart(6) + ' 面', '大きさ', mx.map((v, k) => (v - mn[k]).toFixed(2)).join(' × '));
}
const head = '// CC0 の 3D 素材（Kenney: Castle Kit / Nature Kit / Fantasy Town Kit / Pirate Kit, https://kenney.nl, CC0 1.0）を詰めたもの。\n// tools/build-assets.js で作る。手で書き換えない。\n';
fs.writeFileSync(OUT, head + 'window.SB = window.SB || {};\nSB.ASSET_DATA = ' + JSON.stringify(out) + ';\n');
console.log('書き出し', OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');

// ---- 人の形（Quaternius の CC0 キャラを tools/export-chars.py で GLB にしたもの）を js/char-data.js に ----
{
  const CH = path.join(__dirname, 'chars'), outC = path.join(ROOT, 'js', 'char-data.js'), data = {};
  for (const k of ['knight', 'soldier']) { const f = path.join(CH, k + '.glb'); if (fs.existsSync(f)) data[k] = fs.readFileSync(f).toString('base64'); }
  fs.writeFileSync(outC, '// CC0 のキャラ（Quaternius: Ultimate Animated Character Pack, https://quaternius.com, CC0 1.0）の GLB。tools/build-assets.js で作る。手で書き換えない。\nwindow.SB = window.SB || {};\nSB.CHAR_DATA = ' + JSON.stringify(data) + ';\n');
  console.log('書き出し', outC, (fs.statSync(outC).size / 1024).toFixed(0) + ' KB');
}
