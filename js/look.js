// 騎士の見た目（友達と遊ぶときにロビーで変える）: よろい・羽根飾り・盾の形と色と模様・マント
// 見た目だけで、強さと当たり判定（盾は半径 0.48m の円）は全員同じ
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {}), G = SB.G, M = G.M;
  const BASE_R = 0.48, HT = 0.035, FACE_R = 0.62; // FACE_R: 盾の絵 1 枚が表す範囲（中心から端まで m）
  const C = [['青', 0x2f6fd0, '#2d4f86'], ['赤', 0xc8402f, '#9e3328'], ['緑', 0x3a9a48, '#2f7a3d'], ['黄', 0xd9a52a, '#d2a02c'], ['紫', 0x7a4fc0, '#5f3f8c'], ['白', 0xe8e4da, '#e8e2d4'], ['黒', 0x26262b, '#2b2b30'], ['桃', 0xe07aa4, '#c8688c']];
  const ARMOR = [['銀', 0x9aa3ad, 0x4a525c], ['黒鉄', 0x3a3e46, 0x1d2026], ['金', 0xd0a040, 0x7a5a20], ['銅', 0xa8683f, 0x5c3620], ['白', 0xe2e0da, 0x8d8b86], ['青', 0x3f66a8, 0x22375c], ['赤', 0x9c3a30, 0x561d18], ['緑', 0x47754a, 0x263f28]];
  const css = (hex) => '#' + hex.toString(16).padStart(6, '0');
  const cols = C.map((c) => ({ name: c[0], css: css(c[1]) })), dark = C.map((c) => ({ name: c[0], css: c[2] }));
  // 選べる物の一覧（画面の並び・通信で送る順番もこの順）
  const ROWS = [
    { key: 'armor', label: 'よろい', list: ARMOR.map((a) => ({ name: a[0], css: css(a[1]) })) },
    { key: 'plume', label: '羽根飾り', list: cols },
    { key: 'cape', label: 'マント', list: [{ name: 'なし' }].concat(dark) },
    { key: 'shape', label: '盾の形', list: ['丸', '四角', '騎士', '六角'].map((name) => ({ name })) },
    { key: 'wood', label: '盾の色', list: [{ name: '木', css: '#93673b' }].concat(dark) },
    { key: 'mark', label: '盾の模様', list: ['輪', '十字', 'しま', '星', '四つ割り', '山形', '月', 'なし'].map((name) => ({ name })) },
    { key: 'ink', label: '模様の色', list: dark },
  ];
  // はじめの見た目（羽根と模様は人ごとの色）
  const base = (id) => { const i = Math.max(0, ['p0', 'p1', 'p2', 'p3'].indexOf(id)); return { armor: 0, plume: i, cape: 0, shape: 0, wood: 0, mark: 0, ink: i }; };
  const clean = (o, id) => { const b = base(id); ROWS.forEach((r) => { const v = o && o[r.key]; if (Number.isInteger(v) && v >= 0 && v < r.list.length) b[r.key] = v; }); return b; };
  const pack = (l) => ROWS.map((r) => l[r.key]);
  const unpack = (a, id) => { const o = {}; if (Array.isArray(a)) ROWS.forEach((r, i) => { o[r.key] = a[i]; }); return clean(o, id); };

  // ---- 盾の絵（x は 256×256 の座標。大きいキャンバスなら呼ぶ側で拡大しておく） ----
  // 盾の上は絵の右（+x）。模様は回してから、ふつうの向き（上が -y）で描く
  function paintFace(x, L) {
    const W = 256, k = 128 / FACE_R, R = BASE_R * k;
    const tones = ['#9a6c3f', '#8c5f35', '#a3774a', '#93673b', '#9d7043', '#875a31'];
    x.save(); x.lineCap = 'butt'; x.lineJoin = 'miter';
    for (let i = 0; i < 8; i++) { x.fillStyle = tones[i % 6]; x.fillRect(i * W / 8, 0, W / 8 + 1, W); }
    if (L.wood) { x.globalAlpha = 0.88; x.fillStyle = dark[L.wood - 1].css; x.fillRect(0, 0, W, W); x.globalAlpha = 1; }
    x.strokeStyle = 'rgba(60,35,15,0.3)'; x.lineWidth = 1;
    for (let i = 0; i < 40; i++) { const px = (i * 37) % W; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + 6, W * 0.3, px - 6, W * 0.7, px + 3, W); x.stroke(); }
    for (let i = 1; i < 8; i++) { x.fillStyle = 'rgba(40,22,8,0.45)'; x.fillRect(i * W / 8 - 1, 0, 2, W); }
    x.transform(0, 1, -1, 0, W, 0); x.translate(128, 128);
    const ink = dark[L.ink].css; x.fillStyle = x.strokeStyle = ink;
    const poly = (p) => { x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); };
    switch (L.mark) {
      case 0: x.lineWidth = 20; x.beginPath(); x.arc(0, 0, R * 0.69, 0, 7); x.stroke(); x.strokeStyle = '#d9b35a'; x.lineWidth = 3; for (const r of [0.8, 0.58]) { x.beginPath(); x.arc(0, 0, R * r, 0, 7); x.stroke(); } break;
      case 1: x.fillRect(-17, -128, 34, 256); x.fillRect(-128, -17, 256, 34); break;
      case 2: for (const p of [-58, 0, 58]) x.fillRect(p - 14, -128, 28, 256); break;
      case 3: poly(Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5, r = i % 2 ? 30 : 74; return [Math.sin(a) * r, -Math.cos(a) * r]; })); x.fill(); break;
      case 4: x.fillRect(-128, -128, 128, 128); x.fillRect(0, 0, 128, 128); break;
      case 5: x.lineWidth = 32; for (const y of [-18, 44]) { poly([[-128, y + 60], [0, y - 30], [128, y + 60]]); x.stroke(); } break;
      case 6: x.beginPath(); x.arc(0, 0, 66, 0.9, Math.PI * 2 - 0.9); x.arc(26, 0, 53, Math.PI * 2 - 1.36, 1.36, true); x.fill(); break;
    }
    x.restore();
  }

  // ---- 盾の形 ----
  // 上から時計まわりの輪かく（[右, 上]）。どの形も当たり判定の円をほぼおおう大きさにする
  function outline(shape) {
    const p = [], arc = (f, n) => { for (let i = 0; i < n; i++) p.push(f(i / n)); };
    if (shape === 1) { // 四角（角は丸い）
      const h = 0.45, c = 0.15, q = h - c;
      [[q, q, 0], [q, -q, 1], [-q, -q, 2], [-q, q, 3]].forEach(([cx, cy, s]) => { for (let i = 0; i <= 4; i++) { const a = (s + i / 4) * Math.PI / 2; p.push([cx + Math.sin(a) * c, cy + Math.cos(a) * c]); } });
    } else if (shape === 2) { // 騎士（下がとがる）
      p.push([0, 0.47], [0.46, 0.45]); arc((t) => { const a = t * Math.PI / 2; return [0.46 * Math.cos(a), -0.6 * Math.sin(a)]; }, 8);
      p.push([0, -0.6]); arc((t) => { const a = (1 - (t + 0.125)) * Math.PI / 2; return [-0.46 * Math.cos(a), -0.6 * Math.sin(a)]; }, 8); p.push([-0.46, 0.45]);
    } else if (shape === 3) arc((t) => { const a = t * Math.PI * 2; return [Math.sin(a) * 0.54, Math.cos(a) * 0.54]; }, 6);
    else arc((t) => { const a = t * Math.PI * 2; return [Math.sin(a) * BASE_R, Math.cos(a) * BASE_R]; }, 24);
    return p;
  }
  const geos = {};
  // 板（材質 0: ふち 1: 表 2: 裏）
  function plate(shape, k, ht) {
    const key = shape + ':' + k; if (geos[key]) return geos[key];
    const o = outline(shape).map(([a, b]) => [a * k, b * k]), n = o.length, pos = [], uv = [], g = new THREE.BufferGeometry();
    const put = (x, y, z) => { pos.push(x, y, z); uv.push(0.5 + z / (2 * FACE_R), 0.5 + x / (2 * FACE_R)); };
    const at = (i) => o[i % n];
    for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1); put(a[0], ht, a[1]); put(a[0], -ht, a[1]); put(b[0], -ht, b[1]); put(a[0], ht, a[1]); put(b[0], -ht, b[1]); put(b[0], ht, b[1]); }
    for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1); put(0, ht, 0); put(a[0], ht, a[1]); put(b[0], ht, b[1]); }
    for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1); put(0, -ht, 0); put(b[0], -ht, b[1]); put(a[0], -ht, a[1]); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    g.addGroup(0, n * 6, 0); g.addGroup(n * 6, n * 3, 1); g.addGroup(n * 9, n * 3, 2);
    return (geos[key] = g);
  }
  const rimGeo = new THREE.TorusGeometry(BASE_R, 0.028, 4, 28); rimGeo.rotateX(Math.PI / 2);
  const bossGeo = new THREE.SphereGeometry(0.09, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  function shieldMesh(shape, mats) {
    const g = new THREE.Group(), disc = new THREE.Mesh(plate(shape, 1, HT), mats); disc.castShadow = true; g.add(disc);
    g.add(new THREE.Mesh(shape ? plate(shape, 1.06, HT * 0.7) : rimGeo, M.metal));
    const boss = new THREE.Mesh(bossGeo, M.metal); boss.position.y = HT; g.add(boss);
    return g;
  }
  // 絵のついた盾を 1 枚作る（仲間の盾・ロビーの飾り用）
  function faceTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d'); x.scale(2, 2);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return { x, t };
  }
  function makeShield(L) {
    const f = faceTexture(); paintFace(f.x, L);
    const m = new THREE.MeshLambertMaterial({ map: f.t }), g = shieldMesh(L.shape, [M.metalDark, m, M.wood]);
    g.userData.free = () => { f.t.dispose(); m.dispose(); }; return g;
  }

  // ---- 体（よろい・羽根・マント） ----
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const NX = 4, NY = 7, capeMats = {};
  function makeCape() {
    const g = new THREE.PlaneGeometry(1, 1, NX, NY), m = new THREE.Mesh(g, M.wood); m.castShadow = true; m.frustumCulled = false; m.userData = { t: Math.random() * 9, s: 0 };
    return m;
  }
  function dress(p, L) {
    if (p.ch) {
      p.ch.paint('look-a' + L.armor, { Armor: lin(ARMOR[L.armor][1]), Armor_Dark: lin(ARMOR[L.armor][2]) });
      p.ch.paint('look-p' + L.plume, { Red: lin(C[L.plume][1]) });
    }
    if (!L.cape) { if (p.cape) p.cape.visible = false; return; }
    if (!p.cape) { p.cape = makeCape(); p.group.add(p.cape); }
    const i = L.cape - 1; if (!capeMats[i]) { capeMats[i] = G.lam(parseInt(dark[i].css.slice(1), 16)).clone(); capeMats[i].side = THREE.DoubleSide; }
    p.cape.material = capeMats[i]; p.cape.visible = true; flap(p, 0, 0);
  }
  // マントをゆらす（speed: 進む速さ m/秒。速いほど後ろへなびく）
  function flap(p, speed, dt) {
    const m = p.cape; if (!m || !m.visible) return;
    const u = m.userData; u.t += dt * (2.2 + speed * 1.6); u.s += (speed - u.s) * Math.min(1, dt * 6);
    const a = m.geometry.attributes.position, lift = Math.min(0.95, 0.1 + u.s * 0.11);
    for (let j = 0, n = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, n++) {
      const v = j / NY, s = i / NX - 0.5, ang = lift * (0.45 + 0.55 * v), len = 0.88 * v;
      const wave = Math.sin(u.t - v * 3.2 + s * 1.6) * v * (0.02 + Math.min(0.06, u.s * 0.012));
      a.setXYZ(n, s * (0.5 + 0.28 * v), 1.18 - Math.cos(ang) * len, 0.235 - s * s * 0.3 + Math.sin(ang) * len + wave);
    }
    a.needsUpdate = true; m.geometry.computeVertexNormals();
  }
  SB.Look = { ROWS, FACE_R, base, clean, pack, unpack, paintFace, faceTexture, shieldMesh, makeShield, dress, flap };
})();
