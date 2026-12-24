// 自分で作ったステージ: 障害物の種類・保存（ブラウザに 10 個まで）・データの検査
// 1 つのステージ = { id, name, e: [[敵の種類, x, y, z, 見張り台の高さ]], o: [[障害物の種類, x, z, 向き 0/1]] }
(function () {
  'use strict';
  const SB = window.SB, KEY = 'shieldback.stages', MAX = 10, MAX_E = 60, MAX_O = 80;
  // size: 幅・高さ・奥行き（m）。kind: 矢が刺さる wood / はね返る stone
  // parts: 素材を箱 [名前, x, y, z, 幅, 高さ, 奥行き, 横向きにするか] に合わせて置く（y は下の面）
  const OBJ = {
    crate: { label: '木箱', size: [1.6, 2.1, 1.8], kind: 'wood', parts: [['crate', 0, 0, 0, 1.5, 1.05, 1.75], ['crateBottles', 0, 1.03, 0, 1.2, 1.1, 1.45]] },
    barrel: { label: '樽', size: [1.25, 1.2, 1.25], kind: 'wood', parts: [['barrel', 0, 0, 0, 1.3, 1.2, 1.3]] },
    lowWall: { label: '石垣', size: [4, 1.2, 0.7], kind: 'stone', parts: [['wall', -1, 0, 0, 2, 1.25, 0.7], ['wall', 1, 0, 0, 2, 1.25, 0.7]] },
    highWall: { label: '高い石の壁', size: [4, 2.8, 0.9], kind: 'stone', tall: true, parts: [['wall', -1, 0, 0, 2, 2.9, 0.9], ['wall', 1, 0, 0, 2, 2.9, 0.9]] },
    boards: { label: '板の壁', size: [2.6, 1.9, 0.3], kind: 'wood', boards: true },
    cart: { label: '荷車', size: [2.8, 1.15, 1.8], kind: 'wood', parts: [['cart', 0, 0, 0, 2.8, 1.15, 1.8, 1]] },
    rock: { label: '岩', size: [2.2, 1.9, 2.4], kind: 'stone', parts: [['rockTallE', 0, -0.1, 0, 2.4, 2.1, 2.6]] },
    stall: { label: '屋台', size: [2.6, 3.1, 2.6], kind: 'wood', tall: true, parts: [['stall', 0, 0, 0, 2.6, 3.1, 2.6]] },
    logs: { label: '丸太の山', size: [2.6, 1.3, 2.6], kind: 'wood', parts: [['logPile', 0, -0.05, 0, 2.6, 1.4, 2.6]] },
    hedge: { label: '植えこみ', size: [3, 1.2, 0.9], kind: 'wood', parts: [['hedge', 0, 0, 0, 3, 1.2, 0.9, 1]] },
  };
  const num = (v, a, b) => typeof v === 'number' && isFinite(v) && v >= a && v <= b;
  const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  // 保存された物・友達から届いた物を検査して、使える部分だけ取り出す
  function clean(d) {
    if (!d || typeof d !== 'object') return null;
    const T = SB.ARCHER_TYPES, has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    const e = (Array.isArray(d.e) ? d.e : []).filter((q) => Array.isArray(q) && has(T, q[0]) && num(q[1], -46, 46) && num(q[2], -1, 60) && num(q[3], -492, -10) && num(q[4], 0, 6)).slice(0, MAX_E).map((q) => q.slice(0, 5));
    const o = (Array.isArray(d.o) ? d.o : []).filter((q) => Array.isArray(q) && has(OBJ, q[0]) && num(q[1], -46, 46) && num(q[2], -486, -2) && (q[3] === 0 || q[3] === 1)).slice(0, MAX_O).map((q) => q.slice(0, 4));
    return { id: String(d.id || '').slice(0, 24), name: cleanName(d.name) || '名前のないステージ', e, o };
  }
  function list() {
    let l = []; try { l = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (x) {}
    return (Array.isArray(l) ? l : []).map(clean).filter((s) => s && s.id).slice(0, MAX);
  }
  const write = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (x) { return false; } };
  // 保存（同じ id があれば上書き）。だめなら理由を返す
  function save(s) {
    const l = list(), i = l.findIndex((x) => x.id === s.id);
    if (i < 0 && l.length >= MAX) return `保存できるのは ${MAX} 個までです。いらないステージを消してください。`;
    if (i < 0) l.push(s); else l[i] = s;
    return write(l) ? '' : 'ブラウザに保存できませんでした。';
  }
  SB.Stages = {
    OBJ, MAX, MAX_E, MAX_O, clean, cleanName, list, save,
    get: (id) => list().find((s) => s.id === id) || null,
    remove: (id) => write(list().filter((s) => s.id !== id)),
    blank() {
      const n = list().map((s) => s.name); let i = 1; while (n.includes('ステージ ' + i)) i++;
      return { id: 's' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: 'ステージ ' + i, e: [], o: [] };
    },
  };
})();
