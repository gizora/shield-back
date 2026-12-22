// 本番のステージ: ① 平原 → ② 谷の道 → ③ 坂道 → ④ 城壁の下 → ⑤ 城下町 → 城
// -z の方向へ進む。坂道で高さ 0 → 12m に上がる
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  SB.Worlds = SB.Worlds || {};
  SB.Worlds.stage = function (W) {
    const G = SB.G, M = G.M, scene = G.scene;
    const rnd = G.mulberry(42);
    const SLOPE_TOP = 12, SLOPE_Z0 = -210, SLOPE_Z1 = -300;
    const groundY = (x, z) => (z > SLOPE_Z0 ? 0 : z < SLOPE_Z1 ? SLOPE_TOP : SLOPE_TOP * (SLOPE_Z0 - z) / (SLOPE_Z0 - SLOPE_Z1));
    W.setGround(groundY);
    W.setCorridor((z) => (z > -102 ? [-20, 20] : z > -208 ? [-3.6, 3.6] : z > -302 ? [-6.6, 6.6] : z > -399 ? [-6.6, 8] : [-11, 11]));
    W.setBounds(-499, 6);

    // ================= 地面 =================
    W.addStatic({ x: 0, y: -0.5, z: -75 }, { x: 200, y: 0.5, z: 135 }, 'ground', { mesh: false });
    W.addStatic({ x: 0, y: SLOPE_TOP - 0.5, z: -460 }, { x: 200, y: 0.5, z: 160 }, 'ground', { mesh: false });
    // 坂（傾けた箱。上の面が坂道になる）
    const len = Math.hypot(SLOPE_Z0 - SLOPE_Z1, SLOPE_TOP), ang = Math.atan2(SLOPE_TOP, SLOPE_Z0 - SLOPE_Z1);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang);
    const n = new THREE.Vector3(0, Math.cos(ang), Math.sin(ang));
    const mid = new THREE.Vector3(0, SLOPE_TOP / 2, (SLOPE_Z0 + SLOPE_Z1) / 2).addScaledVector(n, -0.5);
    W.addStatic(mid, { x: 8, y: 0.5, z: len / 2 + 0.3 }, 'ground', { quat: q, mesh: M.dirt });

    grassPlane(0, 0, -80, 300, 300);
    grassPlane(0, SLOPE_TOP, -470, 300, 340);
    dirtStrip(0, 0.015, 2, -102, 4.6);       // 平原の道
    dirtStrip(0, 0.015, -102, -210, 7.4);    // 谷の底
    dirtStrip(0, SLOPE_TOP + 0.015, -300, -399, 6);  // 城壁の下の道
    cobble(0, SLOPE_TOP + 0.015, -399, -500, 22);       // 城下町の石畳
    // 台地のふち（坂の外側の崖の面）
    W.cliff(-130, -7, 0, SLOPE_TOP, -306, -300, 'z', 1, rnd);
    W.cliff(7, 130, 0, SLOPE_TOP, -306, -300, 'z', 1, rnd);

    // ================= ① 平原 =================
    W.addSection(6, '① 平原');
    W.addCheckpoint({ id: 'cp0', x: 0, z: 2, offer: false, label: 'スタート', start: true });
    W.setStart(0, 2, 0);
    W.fence(-21, 6, -21, -96); W.fence(21, 6, 21, -96);
    for (let i = 0; i < 90; i++) { const s = rnd() < 0.5 ? -1 : 1; W.decoTree(s * (25 + rnd() * 60), 20 - rnd() * 125, 0.8 + rnd() * 0.9, rnd); }
    for (let i = 0; i < 20; i++) { const s = rnd() < 0.5 ? -1 : 1; W.decoRock(s * (23 + rnd() * 40), 0, 10 - rnd() * 110, 0.5 + rnd() * 1.2, rnd); }
    // 身を隠せる物（矢が刺さる）
    W.addBlock(-5.2, -2.8, 0, 1.3, -45.6, -44.4, M.plank, 'wood', true);   // 木箱の山
    cart(5, 0, -68.1, 'wood');                                               // 荷車
    W.castleWall(-8, -4, 0, 1.0, -82.4, -81.7);                              // 崩れた石垣
    // 砦（門の両側の壁と 2 つの塔）
    W.castleWall(-40, -2.6, 0, 5, -104, -100, { pillars: 5 });
    W.castleWall(2.6, 40, 0, 5, -104, -100, { pillars: 5 });
    W.castleWall(-2.6, 2.6, 3.6, 5, -104, -100, { solid: false });
    W.stoneTower(-8.5, -5.5, 0, 7, -100, -97);
    W.stoneTower(5.5, 8.5, 0, 7, -100, -97);
    banner(-7, 7, -96.9); banner(7, 7, -96.9);
    W.addArcher({ id: 'fortL', type: 'normal', x: -7, y: 7, z: -97.6 });
    W.addArcher({ id: 'fortR', type: 'normal', x: 7, y: 7, z: -97.6 });
    // とても難しく: 平原の両側の見張り台・砦の壁の上の弩兵とバリスタ
    W.addArcher({ id: 'p1', type: 'rapid', x: -16, z: -38, tower: 4 });
    W.addArcher({ id: 'p2', type: 'normal', x: 16, z: -55, tower: 5 });
    W.addArcher({ id: 'p3', type: 'heavy', x: -15, z: -72, tower: 3 });
    W.addArcher({ id: 'fortX', type: 'crossbow', x: -13, y: 5, z: -100.6 });
    W.addArcher({ id: 'bal1', type: 'ballista', x: 12, y: 5, z: -101.6 });
    W.addCheckpoint({ id: 'cp1', x: 0, z: -90, offer: true, label: '砦の前' });

    // ================= ② 谷の道 =================
    W.addSection(-104, '② 谷の道');
    W.cliff(-70, -4, 0, 9, -208, -104, 'x', 1, rnd);
    W.cliff(4, 70, 0, 9, -208, -104, 'x', -1, rnd);
    for (let i = 0; i < 26; i++) { const s = i % 2 ? -1 : 1; W.decoRock(s * (4.4 + rnd() * 0.3), 0, -106 - rnd() * 100, 0.3 + rnd() * 0.3, rnd); } // 崖の根もとの岩
    for (let i = 0; i < 30; i++) { const s = rnd() < 0.5 ? -1 : 1; W.decoTree(s * (9 + rnd() * 40), -108 - rnd() * 96, 0.7 + rnd() * 0.6, rnd, 9); }
    coverRock(1.4, 3.6, 0, 1.5, -151, -149.4);      // 道の岩（隠れられる）
    coverRock(-3.6, -1.5, 0, 1.4, -184, -182.5);
    W.addArcher({ id: 'valL', type: 'rapid', x: -4.6, y: 9, z: -132 });
    W.addArcher({ id: 'valR', type: 'rapid', x: 4.6, y: 9, z: -162 });
    W.addArcher({ id: 'xbow1', type: 'crossbow', x: 7.6, y: 16, z: -224 });
    W.addArcher({ id: 'valR2', type: 'normal', x: 4.6, y: 9, z: -118 });
    W.addArcher({ id: 'valL2', type: 'heavy', x: -4.6, y: 9, z: -148 });
    W.addArcher({ id: 'valR3', type: 'fire', x: 4.6, y: 9, z: -178 });
    W.addArcher({ id: 'valL3', type: 'rapid', x: -4.6, y: 9, z: -196 });
    W.addArcher({ id: 'cat1', type: 'catapult', x: -14, y: 9, z: -165 });
    W.addCheckpoint({ id: 'cp2', x: 0, z: -203, offer: true, label: '谷の出口' });

    // ================= ③ 坂道 =================
    W.addSection(-208, '③ 坂道');
    W.cliff(-70, -7, 0, 16, -302, -206, 'x', 1, rnd);
    W.cliff(7, 70, 0, 16, -302, -206, 'x', -1, rnd);
    for (let i = 0; i < 24; i++) { const s = rnd() < 0.5 ? -1 : 1; W.decoTree(s * (10 + rnd() * 40), -210 - rnd() * 90, 0.7 + rnd() * 0.6, rnd, 16); }
    W.addArcher({ id: 'thrL', type: 'thrower', x: -3, y: SLOPE_TOP, z: -305 });
    W.addArcher({ id: 'thrR', type: 'thrower', x: 3.5, y: SLOPE_TOP, z: -306 });
    W.addArcher({ id: 'heavy1', type: 'heavy', x: 7.6, y: 16, z: -284 });
    W.addArcher({ id: 's1', type: 'rapid', x: -7.6, y: 16, z: -238 });
    W.addArcher({ id: 's2', type: 'normal', x: 7.6, y: 16, z: -258 });
    W.addArcher({ id: 'cat2', type: 'catapult', x: 15, y: 16, z: -250 });
    W.addLauncher({ x0: -4, x1: 4, z: -301.5, y: SLOPE_TOP, zone: [-300, -214], interval: [3.2, 4.8], boulderEvery: 3 });
    // 丸太置き場（見た目）
    if (!W.prop('logPile', -0.8, SLOPE_TOP, -305, Math.PI / 2, 4.4)) for (let i = 0; i < 4; i++) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 3.2, 8), M.wood); lg.rotation.z = Math.PI / 2;
      lg.position.set(-1 + (i % 2) * 0.2, SLOPE_TOP + 0.4 + Math.floor(i / 2) * 0.75, -304.5 - (i % 2) * 0.8); lg.castShadow = true; scene.add(lg);
    }
    W.addCheckpoint({ id: 'cp3', x: 0, z: -312, offer: true, label: '坂の上' });

    // ================= ④ 城壁の下 =================
    W.addSection(-302, '④ 城壁の下');
    W.castleWall(-13, -7, SLOPE_TOP, SLOPE_TOP + 12, -399, -302, { pillars: 6 });
    for (let i = 0; i < 18; i++) W.decoRock(9 + rnd() * 1.5, SLOPE_TOP, -304 - i * 5.2, 0.7 + rnd() * 0.7, rnd);
    for (let i = 0; i < 30; i++) W.decoTree(14 + rnd() * 40, -305 - rnd() * 90, 0.8 + rnd() * 0.7, rnd, SLOPE_TOP);
    W.addBlock(0.8, 3.4, SLOPE_TOP, SLOPE_TOP + 1.2, -345.3, -344.7, M.plank, 'wood', true);  // 木の柵（隠れられる）
    cart(5.5, SLOPE_TOP, -375.1, 'wood');                                                       // 荷車
    W.addArcher({ id: 'wallA', type: 'rapid', x: -7.6, y: SLOPE_TOP + 12, z: -332 });
    W.addArcher({ id: 'wallB', type: 'fire', x: -7.6, y: SLOPE_TOP + 12, z: -362 });
    W.addArcher({ id: 'wallC', type: 'heavy', x: -7.6, y: SLOPE_TOP + 12, z: -385 });
    W.addArcher({ id: 'wallD', type: 'crossbow', x: -7.6, y: SLOPE_TOP + 12, z: -314 });
    W.addArcher({ id: 'bal2', type: 'ballista', x: -9, y: SLOPE_TOP + 12, z: -350 });
    W.addArcher({ id: 'r1', type: 'normal', x: 12, z: -338, tower: 3 });
    W.addArcher({ id: 'r2', type: 'rapid', x: 13, z: -368, tower: 3 });
    // 門の壁
    W.castleWall(-40, -2.6, SLOPE_TOP, SLOPE_TOP + 8, -399, -394, { pillars: 5 });
    W.castleWall(2.6, 40, SLOPE_TOP, SLOPE_TOP + 8, -399, -394, { pillars: 5 });
    W.castleWall(-2.6, 2.6, SLOPE_TOP + 4.4, SLOPE_TOP + 8, -399, -394, { solid: false });
    banner(-2.9, SLOPE_TOP + 7.6, -393.9); banner(2.9, SLOPE_TOP + 7.6, -393.9);
    W.addArcher({ id: 'gate', type: 'normal', x: 5, y: SLOPE_TOP + 8, z: -394.6 });
    W.addArcher({ id: 'gate2', type: 'crossbow', x: -5, y: SLOPE_TOP + 8, z: -394.6 });
    W.addCheckpoint({ id: 'cp4', x: 0, z: -388, offer: true, label: '門の前' });

    // ================= ⑤ 城下町 =================
    W.addSection(-399, '⑤ 城下町');
    // 通りの両側の家並み（通りの外。奥にもう 1 列）。[z0, z1, 階の数]
    const rowL = [[-402, -416, 2], [-419, -437, 3], [-440, -452, 2], [-455, -472, 3], [-475, -488, 2]];
    const rowR = [[-402, -411, 3], [-414, -430, 2], [-433, -449, 3], [-452, -466, 2], [-469, -488, 2]];
    // 地上にいた兵器と投石兵は、通りぞいの家（2 階建て）の平らな屋上に置く（ユーザーの指示）。[x, z, 種類, id]
    const ROOF_Y = SLOPE_TOP + 3.1 * 2 + 0.12;
    const roofL = [[-14, -409, 'catapult', 'cat3']], roofR = [[14, -471.4, 'thrower', 'thr3'], [14, -485.6, 'ballista', 'bal3']];
    // 投石兵とバリスタの家は屋根全体を屋上にする（切妻の屋根がバリスタの見通しをふさがないように）
    const roofExtra = [-476.1, -480.9];
    const flatOf = (list, z0, z1) => list.map((r) => r[1]).concat(list === roofR ? roofExtra : []).filter((z) => z > z0 && z < z1);
    for (const [z1, z0, f] of rowL) W.townHouse(-16.5, -11.5, z0, z1, SLOPE_TOP, f, 1, rnd, { flat: flatOf(roofL, z0, z1) });
    for (const [z1, z0, f] of rowR) W.townHouse(11.5, 16.5, z0, z1, SLOPE_TOP, f, -1, rnd, { flat: flatOf(roofR, z0, z1) });
    for (const [x, z, type, id] of roofL.concat(roofR)) W.addArcher({ id, type, x, y: ROOF_Y, z });
    for (const sgn of [-1, 1]) for (let z = -401; z > -486; ) {
      const l = 10 + Math.floor(rnd() * 9), z0 = Math.max(-488, z - l);
      W.townHouse(sgn < 0 ? -23 : 18, sgn < 0 ? -18 : 23, z0, z, SLOPE_TOP, 2 + (rnd() < 0.4 ? 1 : 0), sgn < 0 ? 1 : -1, rnd);
      z = z0 - 2.5;
    }
    // 家と家のすきまの奥に生け垣
    for (const sgn of [-1, 1]) { const row = sgn < 0 ? rowL : rowR; for (let i = 0; i + 1 < row.length; i++) W.batch('hedge', { x: sgn * 14, y: SLOPE_TOP, z: (row[i][1] + row[i + 1][0]) / 2, sx: 5, sy: 1.6, sz: 1.2, ry: Math.PI / 2 }); }
    // 通りのランタン
    for (let z = -405; z > -488; z -= 11) for (const sgn of [-1, 1]) W.prop('lantern', sgn * 10.6, SLOPE_TOP, z + (sgn > 0 ? 5 : 0), 0, 1.7);
    // 隠れられる物（屋台・荷車・木箱）。真ん中（|x| < 2）は空けておく
    stall(-5, -430, 'stall'); stall(4.6, -413, 'stallGreen'); stall(4.2, -457, 'stall');
    cart(-4.5, SLOPE_TOP, -406.5, 'wood'); cart(4.6, SLOPE_TOP, -440, 'wood'); cart(-4.6, SLOPE_TOP, -463, 'wood'); cart(4.6, SLOPE_TOP, -476, 'wood');
    crates(-3.6, -445); crates(3.6, -427); crates(3.2, -466); crates(-3.2, -485);
    // 見張りの石の塔（射手が上に立つ）
    const watch = (id, type, x, z, h) => { W.stoneTower(x - 1.4, x + 1.4, SLOPE_TOP, SLOPE_TOP + h, z - 1.4, z + 1.4); W.addArcher({ id, type, x, y: SLOPE_TOP + h, z }); };
    watch('xbow2', 'crossbow', 9, -428, 3);
    watch('heavy2', 'heavy', -9, -455, 5);
    watch('fire2', 'fire', -7.5, -478, 3);
    watch('f1', 'rapid', -9, -421, 4);
    watch('f2', 'normal', 9, -448, 4);
    // 後ろから追ってくる速射の弓兵（町に入ってしばらくすると現れる）
    W.addArcher({ id: 'chaseL', type: 'rapid', x: -3, z: -400, pursuer: { side: -1, trigger: -412 } });
    W.addArcher({ id: 'chaseR', type: 'rapid', x: 3, z: -400, pursuer: { side: 1, trigger: -412 } });
    W.addArcher({ id: 'chaseC', type: 'normal', x: 0, z: -400, pursuer: { side: 0, trigger: -425 } });
    W.addCheckpoint({ id: 'cp5', x: 0, z: -442, offer: true, label: '城下町' });
    // 町の外の木（家並みのうしろ）
    for (let i = 0; i < 70; i++) { const sg = rnd() < 0.5 ? -1 : 1; W.decoTree(sg * (26 + rnd() * 34), -400 - rnd() * 86, 0.9 + rnd() * 0.8, rnd, SLOPE_TOP); }

    // ================= 城 =================
    W.addSection(-484, '城');
    castle(0, -491);

    // ================= 草むらと茂み（見た目だけ。まとめて描く） =================
    const tuft = (x0, x1, z0, z1, y, n, keepOut) => {
      for (let i = 0; i < n; i++) {
        const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
        if (keepOut && Math.abs(x) < keepOut) continue;
        const r = rnd(), name = r < 0.45 ? 'grass' : r < 0.75 ? 'grassLarge' : r < 0.9 ? 'bush' : 'bushLarge';
        W.batch(name, { x, y: (y == null ? groundY(x, z) : y) - 0.02, z, s: name.startsWith('bush') ? 2.6 + rnd() * 2 : 1.9 + rnd() * 1.2, ry: rnd() * 6.28 });
      }
    };
    tuft(-24, 24, 6, -98, 0, 320, 2.6);          // 平原
    tuft(-60, 60, 10, -100, 0, 140, 22);        // 平原の柵の外
    tuft(-30, 30, -306, -398, SLOPE_TOP, 90, 3.2); // 城壁の下（壁の中は見えない）

    // ---------- 部品 ----------
    // 荷車（当たり判定は箱、見た目は素材。素材がなければ箱）
    function cart(x, y, z, kind) {
      if (!W.prop('cart', x, y, z, Math.PI / 2, 2.1)) { W.addBlock(x - 1.4, x + 1.4, y, y + 1.4, z - 0.9, z + 0.9, M.wood, kind, true); return; }
      W.hitBox(x - 1.4, x + 1.4, y, y + 1.15, z - 0.9, z + 0.9, kind, true, false);
    }
    // 隠れられる岩
    function coverRock(x0, x1, y0, y1, z0, z1) {
      if (!W.prop('rockTallE', (x0 + x1) / 2, y0 - 0.1, (z0 + z1) / 2, rnd() * 6, [(x1 - x0) * 1.15, (y1 - y0) * 1.2, null])) { W.addBlock(x0, x1, y0, y1, z0, z1, M.rock, 'stone', true); return; }
      W.hitBox(x0, x1, y0, y1, z0, z1, 'stone', true, false);
    }
    // 旗（見た目だけ）
    function banner(x, y, z) { W.prop('flagBanner', x, y - 4.6, z, -Math.PI / 2, 2.2); }
    function grassPlane(x, y, z, w, d) {
      const g = new THREE.PlaneGeometry(w, d, Math.round(w / 5), Math.round(d / 5)); g.rotateX(-Math.PI / 2);
      const p = g.attributes.position, col = [], c = new THREE.Color();
      for (let i = 0; i < p.count; i++) { c.setHSL(0.24 + rnd() * 0.04, 0.42 + rnd() * 0.12, 0.33 + rnd() * 0.06).convertSRGBToLinear(); col.push(c.r, c.g, c.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      m.position.set(x, y, z); m.receiveShadow = true; scene.add(m);
    }
    function dirtStrip(x, y, z0, z1, w) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, Math.abs(z0 - z1)), M.dirt);
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m);
    }
    // 石畳（石の色を少しずつ変えたマス）
    function cobble(x, y, z0, z1, w) {
      const d = Math.abs(z0 - z1), g = new THREE.PlaneGeometry(w, d, Math.round(w / 1.1), Math.round(d / 1.1)).toNonIndexed(); g.rotateX(-Math.PI / 2);
      const p = g.attributes.position, col = [], c = new THREE.Color();
      for (let i = 0; i < p.count; i += 3) { c.setHSL(0.08 + rnd() * 0.03, 0.06 + rnd() * 0.05, 0.42 + rnd() * 0.1).convertSRGBToLinear(); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      m.position.set(x, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m);
    }
    // 屋台（隠れられる）
    function stall(x, z, name) {
      const y = SLOPE_TOP;
      if (!W.prop(name, x, y, z, x < 0 ? -Math.PI / 2 : Math.PI / 2, 2.6)) { W.addBlock(x - 1.3, x + 1.3, y, y + 2.4, z - 1.3, z + 1.3, M.wood, 'wood', true); return; }
      W.hitBox(x - 1.3, x + 1.3, y, y + 3.1, z - 1.3, z + 1.3, 'wood', true, false);
    }
    // 積んだ木箱（隠れられる）
    // 積んだ木箱と樽（隠れられる）。素材がなければ箱
    function crates(x, z) {
      const y = SLOPE_TOP;
      if (!AS_OK('crate')) {
        W.addBlock(x - 0.95, x + 0.95, y, y + 1.1, z - 0.7, z + 0.7, M.plank, 'wood', true);
        W.addBlock(x - 0.45, x + 0.45, y + 1.1, y + 1.9, z - 0.45, z + 0.4, M.wood, 'wood', true); return;
      }
      W.prop('crate', x, y, z - 0.3, 0, 1.35);                       // 下の木箱（1.46 × 1.04 × 1.77）
      W.prop('crateBottles', x, y + 1.0, z - 0.3, rnd() * 0.3 - 0.15, 1.15); // 上に瓶の入った木箱
      W.prop('barrel', x, y, z + 1.15, rnd() * 6, 0.95);                // 横に樽
      W.hitBox(x - 0.8, x + 0.8, y, y + 2.1, z - 1.2, z + 0.5, 'wood', true, false);
      W.hitBox(x - 0.62, x + 0.62, y, y + 1.15, z + 0.5, z + 1.8, 'wood', true, false);
    }
    function AS_OK(name) { return !!(SB.Assets && SB.Assets.has(name)); }
    // 城: 正面の城壁と城門（門の左右に屋根つきの塔）、奥に本丸。門をくぐるとクリア
    function castle(x, doorZ) {
      const y = SLOPE_TOP, gw = 2.7, wz0 = doorZ - 5;
      W.castleWall(-70, x - gw, y, y + 11, wz0, doorZ, { pillars: 5 });
      W.castleWall(x + gw, 70, y, y + 11, wz0, doorZ, { pillars: 5 });
      W.castleWall(x - gw, x + gw, y + 5.6, y + 11, wz0, doorZ, { solid: false });
      // 門の両わきの塔（壁より前に出る）
      for (const sgn of [-1, 1]) W.stoneTower(x + sgn * gw + (sgn < 0 ? -4.6 : 0), x + sgn * gw + (sgn < 0 ? 0 : 4.6), y, y + 15, wz0 - 0.5, doorZ + 2.2, { roof: 'towerRoofHigh' });
      // 壁の角の塔
      for (const sgn of [-1, 1]) W.stoneTower(sgn * 30 - 2.5, sgn * 30 + 2.5, y, y + 14, wz0 - 0.5, doorZ + 1.2, { roof: 'towerRoof' });
      // 本丸（壁の奥。見た目だけ）
      W.stoneTower(x - 7, x + 7, y, y + 22, doorZ - 30, doorZ - 16, {});
      for (const sgn of [-1, 1]) W.stoneTower(x + sgn * 10 - 3, x + sgn * 10 + 3, y, y + 27, doorZ - 27, doorZ - 21, { roof: 'towerRoofHigh' });
      W.stoneTower(x - 3, x + 3, y + 22, y + 32, doorZ - 26, doorZ - 20, { roof: 'towerRoofHigh' });
      for (const sgn of [-1, 1]) W.prop('flagPennant', x + sgn * 10, y + 27 + 6.2, doorZ - 24, 0, 3);
      W.prop('flagPennant', x, y + 32 + 6.2, doorZ - 23, 0, 3.6);
      for (const sgn of [-1, 1]) banner(x + sgn * (gw + 0.3), y + 11, doorZ + 0.1);
      // 門の中（暗い通路）と、奥の中庭の石畳
      const dark = new THREE.Mesh(new THREE.BoxGeometry(gw * 2, 5.6, 0.2), new THREE.MeshBasicMaterial({ color: 0x1a1512 }));
      dark.position.set(x, y + 2.8, wz0 - 0.3); scene.add(dark);
      cobble(x, y + 0.02, wz0 - 0.4, wz0 - 34, 30);
      // 門の落とし格子（素材 metal-gate。クリアすると上へ上がる）。素材がなければ木の扉 2 枚
      const port = AS_OK('metalGate') ? W.prop('metalGate', x, y, doorZ - 0.6, Math.PI / 2, [null, 5.7, gw * 2 + 0.3]) : null;
      const leaves = [], portY = port ? port.position.y : 0; let openNo = 0;
      if (!port) for (const sgn of [-1, 1]) {
        const g = new THREE.Group(); g.position.set(x + sgn * gw, y, doorZ - 0.4);
        const plank = new THREE.Mesh(new THREE.BoxGeometry(gw, 5.5, 0.22), M.woodDark); plank.position.set(-sgn * gw / 2, 2.75, 0); plank.castShadow = true; g.add(plank);
        for (const by of [1.1, 2.75, 4.4]) { const band = new THREE.Mesh(new THREE.BoxGeometry(gw * 0.96, 0.14, 0.26), M.metalDark); band.position.set(-sgn * gw / 2, by, 0); g.add(band); }
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 5, 10), M.metal); ring.position.set(-sgn * (gw - 0.45), 2.4, 0.16); g.add(ring);
        scene.add(g); leaves.push({ g, sgn });
      }
      const lamp = new THREE.PointLight(0xffb060, 1.0, 14); lamp.position.set(x, y + 4.6, doorZ + 1.5); scene.add(lamp);
      W.setHouse({ x, doorZ, halfW: gw - 0.3, name: '城', open() {
        for (const l of leaves) l.g.rotation.y = -l.sgn * 1.35;
        dark.visible = false; // 奥の中庭が見えるように
        if (!port) return;
        // 落とし格子を 1.4 秒かけて上げる（画面の時間で動かす）
        const t0 = performance.now(), y0 = portY, my = ++openNo;
        const step = () => { if (my !== openNo) return; const k = Math.min(1, (performance.now() - t0) / 1400); port.position.y = y0 + 5.2 * (1 - Math.pow(1 - k, 2)); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      }, close() { // もう一度遊ぶとき
        for (const l of leaves) l.g.rotation.y = 0;
        dark.visible = true; openNo++; if (port) port.position.y = portY;
      } });
    }
  };
})();
