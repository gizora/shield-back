// ロビー: 城の中庭。友達と遊ぶ前に集まる所（ステージから離れた z = 400 のあたりに、はじめて入ったときに作る）
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  SB.Worlds = SB.Worlds || {};
  SB.Worlds.lobby = function (W) {
    const G = SB.G, M = G.M, scene = G.scene, rnd = G.mulberry(7), Z = 400, H = 12.5, T = 2.2, WY = 5;
    const has = (n) => !!(SB.Assets && SB.Assets.has(n));
    // 地面と石畳
    const plane = (y, w, seg, col) => {
      const g = new THREE.PlaneGeometry(w, w, seg, seg).toNonIndexed(); g.rotateX(-Math.PI / 2);
      const n = g.attributes.position.count, a = [], c = new THREE.Color();
      for (let i = 0; i < n; i += 3) { col(c).convertSRGBToLinear(); for (let k = 0; k < 3; k++) a.push(c.r, c.g, c.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); m.position.set(0, y, Z); m.receiveShadow = true; scene.add(m);
    };
    plane(-0.02, 320, 50, (c) => c.setHSL(0.24 + rnd() * 0.04, 0.42 + rnd() * 0.12, 0.33 + rnd() * 0.06));
    plane(0.015, H * 2 + 1, 23, (c) => c.setHSL(0.08 + rnd() * 0.03, 0.06 + rnd() * 0.05, 0.42 + rnd() * 0.1));
    // まわりの城壁と角の塔。北（正面）は落とし格子の門
    const gw = 2.5;
    W.castleWall(-H - T, -gw, 0, WY, Z - H - T, Z - H, { pillars: 3 });
    W.castleWall(gw, H + T, 0, WY, Z - H - T, Z - H, { pillars: 3 });
    W.castleWall(-H - T, H + T, 0, WY, Z + H, Z + H + T, { pillars: 3 });
    W.castleWall(-H - T, -H, 0, WY, Z - H, Z + H, { pillars: 3 });
    W.castleWall(H, H + T, 0, WY, Z - H, Z + H, { pillars: 3 });
    if (has('metalGate')) W.prop('metalGate', 0, 0, Z - H - 0.8, Math.PI / 2, [null, WY, gw * 2 + 0.3]);
    for (const s of [-1, 1]) {
      W.stoneTower(s * (gw + 1.6) - 1.6, s * (gw + 1.6) + 1.6, 0, 8, Z - H - T - 0.3, Z - H + 0.7, { roof: 'towerRoof' });
      W.prop('flagBanner', s * (gw + 1.6), 2.2, Z - H + 0.8, -Math.PI / 2, 2.0);
      for (const e of [-1, 1]) W.stoneTower(s * (H + 1) - 2, s * (H + 1) + 2, 0, 7.5, Z + e * (H + 1) - 2, Z + e * (H + 1) + 2, { roof: 'towerRoof' });
    }
    for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, r = 24 + rnd() * 45; W.decoTree(Math.cos(a) * r, Z + Math.sin(a) * r, 0.9 + rnd() * 0.8, rnd); }

    // まんなかのたき火と、丸太のいす
    const cyl = (r, l, m, x, y, z, ry, tilt) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 8), m); o.rotation.set(0, ry, Math.PI / 2 - (tilt || 0), 'YXZ'); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); };
    const fire = { x: 0, y: 0.3, z: Z };
    for (let i = 0; i < 5; i++) { const a = i * 1.257; cyl(0.09, 0.95, M.woodDark, Math.cos(a) * 0.24, 0.24, Z + Math.sin(a) * 0.24, -a, -0.5); }
    for (let i = 0; i < 10; i++) { const a = i * 0.628, s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), M.rock); s.position.set(Math.cos(a) * 0.78, 0.08, Z + Math.sin(a) * 0.78); s.rotation.set(i, i * 2, 0); s.castShadow = true; scene.add(s); }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTex(), color: 0xff9a40, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glow.position.set(0, 0.6, Z); glow.scale.setScalar(2.4); scene.add(glow);
    W.addSolidCircle(0, Z, 0.9);
    for (const a of [0.35, 1.57, 2.79]) { const x = Math.cos(a) * 2.9, z = Z + Math.sin(a) * 2.9; cyl(0.27, 1.9, M.wood, x, 0.26, z, Math.PI / 2 - a); W.addSolidCircle(x, z, 0.55); }

    // 木の札（絵の中に文字を描く）
    const sign = (text, x, y, z, w) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d');
      g.fillStyle = '#7a5531'; g.fillRect(0, 0, 256, 80); g.strokeStyle = '#4a3018'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 72);
      g.fillStyle = '#f4e6c4'; g.font = 'bold 44px "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 43);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, w * 80 / 256, 0.08), [M.wood, M.wood, M.wood, M.wood, new THREE.MeshLambertMaterial({ map: t }), M.wood]); m.position.set(x, y, z); m.castShadow = true; scene.add(m);
    };
    const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
    // 見た目を変える台: 光る台と、うしろの盾かけ
    const spot = (x, z) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.06, 12), M.stone); b.position.set(x, 0.05, z); b.receiveShadow = true; scene.add(b);
      const r = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.04, 6, 36), new THREE.MeshBasicMaterial({ color: 0xffd36a })); r.rotation.x = Math.PI / 2; r.position.set(x, 0.1, z); scene.add(r);
    };
    const ax = -7, az = Z - 7.4; spot(ax, az);
    for (const s of [-1, 1]) box(0.16, 2.9, 0.16, M.woodDark, ax + s * 1.9, 1.45, az - 2.2);
    for (const y of [0.85, 2.0]) box(3.9, 0.12, 0.12, M.wood, ax, y, az - 2.2);
    [[1, 0, 1, 5], [2, 2, 1, 5], [0, 1, 3, 3]].forEach(([shape, wood, mark, ink], i) => {
      const s = SB.Look.makeShield({ armor: 0, plume: 0, cape: 0, shape, wood, mark, ink }); 
      const g = new THREE.Group(); g.add(s); s.rotation.set(Math.PI / 2, 0, Math.PI, 'ZYX'); g.position.set(ax + (i - 1) * 1.2, 1.45, az - 2.05); scene.add(g);
    });
    sign('見た目', ax, 2.85, az - 2.15, 1.7); W.hitBox(ax - 2, ax + 2, 0, 3, az - 2.5, az - 1.9, 'wood', true, false);
    // 遊び方を決める板
    const bx = 7, bz = Z - 7.4; spot(bx, bz);
    for (const s of [-1, 1]) box(0.18, 2.9, 0.18, M.woodDark, bx + s * 1.5, 1.45, bz - 2.2);
    box(2.9, 1.5, 0.1, M.plank, bx, 1.55, bz - 2.15);
    const paper = new THREE.MeshLambertMaterial({ color: 0xd8c8a0 });
    [[-0.85, 1.6, 0.7, 0.95, 0.04], [0, 1.5, 0.65, 0.85, -0.05], [0.85, 1.65, 0.7, 0.8, 0.03]].forEach(([x, y, w, h, r]) => { const p = box(w, h, 0.02, paper, bx + x, y, bz - 2.08); p.rotation.z = r; });
    sign('遊び方', bx, 2.75, bz - 2.1, 1.7); W.hitBox(bx - 1.7, bx + 1.7, 0, 3, bz - 2.5, bz - 1.9, 'wood', true, false);

    // 壁ぎわの屋台・荷車・木箱
    const put = (name, x, z, ry, s, hx, h, hz) => { if (W.prop(name, x, 0, z, ry, s)) W.hitBox(x - hx, x + hx, 0, h, z - hz, z + hz, 'wood', true, false); };
    put('stall', -10.6, Z + 1, -Math.PI / 2, 2.4, 1.2, 2.9, 1.3); put('stallGreen', 10.6, Z + 1, Math.PI / 2, 2.4, 1.2, 2.9, 1.3);
    put('cart', 8.5, Z + 9.6, 0.1, 2.0, 1.4, 1.2, 1.2);
    put('crate', -9.6, Z + 9.8, 0.2, 1.35, 0.8, 1.05, 0.95); put('barrel', -8.0, Z + 10.4, 0, 0.95, 0.6, 1.1, 0.6); put('barrel', -10.9, Z + 8.2, 1, 0.95, 0.6, 1.1, 0.6);
    put('barrel', 11.2, Z - 2.2, 2, 0.95, 0.6, 1.1, 0.6);
    return { z: Z, x0: -H + 0.4, x1: H - 0.4, z0: Z - H + 1.1, z1: Z + H - 0.4, fire, start: (i) => ({ x: [-1.2, 1.2, -3.4, 3.4][i] || 0, z: Z + 6.5 }), spots: [{ id: 'look', x: ax, z: az, text: '見た目を変える' }, { id: 'board', x: bx, z: bz, text: '遊び方を決める' }] };
  };
})();
