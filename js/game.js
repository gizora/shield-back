// Shield Back ── ゲーム本体
// 矢・石・丸太・盾の破片は Jolt Physics の剛体。盾と主人公と射手は「動かされる物体（キネマティック）」。
(function () {
  'use strict';
  const SB = window.SB, P = SB.Phys, AU = SB.Audio, A = SB.Abil, G = SB.G;
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const { UP, ZAX, M, scene, camera, renderer, fx, sun } = G;
  SB.mode = 'stage';
  // 友達と遊ぶときの状態（中身は js/mp.js が入れる）。on: 遊んでいる最中 / sim: 自分が敵の動きを受け持つ人
  const MP = (SB.MP = SB.MP || { on: false, sim: false });

  // ================= 調整できる値（調整パネル・ブラウザに保存） =================
  const DEF = {
    // 射手の種類ごとの 矢の速さ（m/秒）・撃つ間隔（秒・前後 30% ばらつく）・弓を引く時間（予告・秒）
    types: {
      normal: { speed: 32, interval: 2.2, draw: 0.75 },
      rapid: { speed: 24, interval: 1.0, draw: 0.4 },
      heavy: { speed: 46, interval: 3.8, draw: 1.1 },
      crossbow: { speed: 40, interval: 3.6, draw: 0.8 },
      fire: { speed: 30, interval: 2.6, draw: 0.9 },
      thrower: { speed: 15, interval: 3.0, draw: 0.9 },
      ballista: { speed: 55, interval: 5.0, draw: 1.8 },
      catapult: { speed: 2.6, interval: 5.5, draw: 1.4 },
    },
    parryWindow: 0.18, parryRepress: 0.45, lead: 0.85, spread: 0.5, shieldHP: 10, sens: 1.0, slow: false, sound: true,
  };
  const STORE = 'shieldback.cfg.v3';
  function mergeCfg(dst, src) {
    Object.keys(dst).forEach((k) => {
      if (!src || !(k in src)) return;
      if (dst[k] && typeof dst[k] === 'object') { if (src[k] && typeof src[k] === 'object') mergeCfg(dst[k], src[k]); }
      else dst[k] = src[k];
    });
    return dst;
  }
  const CFG = (SB.cfg = (function () { const c = JSON.parse(JSON.stringify(DEF)); try { mergeCfg(c, JSON.parse(localStorage.getItem(STORE) || 'null')); } catch (e) {} return c; })());
  // 友達と遊ぶ間は、公平にするため調整の値を初期値にそろえる（マウス感度と音だけは自分の値）
  let ownCfg = null;
  const saveCfg = () => { const c = ownCfg ? Object.assign(ownCfg, { sens: CFG.sens, sound: CFG.sound }) : CFG; try { localStorage.setItem(STORE, JSON.stringify(c)); } catch (e) {} };
  function lockCfg(on) {
    if (on && !ownCfg) { ownCfg = JSON.parse(JSON.stringify(CFG)); const d = JSON.parse(JSON.stringify(DEF)); d.sens = CFG.sens; d.sound = CFG.sound; mergeCfg(CFG, d); }
    else if (!on && ownCfg) { const c = Object.assign(ownCfg, { sens: CFG.sens, sound: CFG.sound }); ownCfg = null; mergeCfg(CFG, c); }
  }

  const ARCHER_TYPES = {
    normal: { label: '普通の弓兵', tunic: 0x8e2f2b, hood: 0x5a1e1c, bow: 1.0, ind: [255, 80, 50], pitch: 1.0 },
    rapid: { label: '速射の弓兵（短い弓）', tunic: 0x3f7a3a, hood: 0x24461f, bow: 0.78, ind: [255, 205, 60], pitch: 1.35 },
    heavy: { label: '強弓の弓兵（長い弓）', tunic: 0x4a3a6e, hood: 0x2a2140, bow: 1.35, ind: [205, 90, 255], pitch: 0.7 },
    crossbow: { label: '弩兵（3 連射）', tunic: 0x4c5a66, hood: 0x2f3840, bow: 0.62, ind: [110, 200, 255], pitch: 1.7, burst: 3, burstGap: 0.22, spreadMul: 1.6 },
    fire: { label: '火矢の弓兵', tunic: 0xa25d1c, hood: 0x5c3210, bow: 1.0, ind: [255, 140, 30], pitch: 0.9, fire: true },
    thrower: { label: '投石兵', tunic: 0x6b6250, hood: 0x403a2e, bow: 0, ind: [225, 225, 215], pitch: 1, weapon: 'rock' },
    // 兵器: バリスタは太い大矢を一直線に撃つ（ねらいの赤い線が予告）。カタパルトは大きな岩を高く投げる（落ちる場所に赤い輪が予告）
    ballista: { label: 'バリスタ（大矢）', tunic: 0x5a2d2d, hood: 0x33191a, bow: 0, ind: [255, 40, 40], pitch: 0.55, weapon: 'bolt', siege: true, range: 85 },
    catapult: { label: 'カタパルト（大岩）', tunic: 0x5a4a2d, hood: 0x33291a, bow: 0, ind: [255, 120, 40], pitch: 0.5, weapon: 'lob', siege: true, range: 95, noSight: true },
    // 対戦で坂道に置ける仕掛け（ひとり用の坂道の丸太は world.launchers が受け持つ）
    logTrap: { label: '丸太の仕掛け', tunic: 0x5a4a2d, hood: 0x33291a, bow: 0, ind: [255, 190, 90], pitch: 0.5, weapon: 'roll', roll: 'log', trap: true, siege: true, range: 85, noSight: true, fixed: { speed: 2.5, interval: 5, draw: 1.0 } },
    boulderTrap: { label: '大岩の仕掛け', tunic: 0x4a4a4a, hood: 0x2a2a2a, bow: 0, ind: [255, 150, 90], pitch: 0.5, weapon: 'roll', roll: 'boulder', trap: true, siege: true, range: 85, noSight: true, fixed: { speed: 2.5, interval: 8, draw: 1.4 } },
  };
  SB.ARCHER_TYPES = ARCHER_TYPES;

  const STICK_COS = 0.42, STICK_SPEED = 12, HURT_SPEED = 7, SHIELD_HT = 0.035, CHEST_Y = 1.22, BASE_R = 0.48;
  const HEAVY = {
    rock: { r: 0.22, mass: 6, dmg: 2, name: '石' },
    log: { r: 0.4, half: 1.5, mass: 120, dmg: 3, name: '丸太' },
    boulder: { r: 0.85, mass: 500, dmg: 5, name: '大岩' },
    catRock: { r: 0.6, mass: 80, dmg: 4, name: 'カタパルトの岩' },
  };
  const BOLT_DMG = 3; // バリスタの大矢: 刺さると 1 本分 ＋ これだけ盾が傷む（合計 4）

  const stats = (SB.stats = { fired: 0, blocked: 0, stuck: 0, deflected: 0, parried: 0, hitsTaken: 0, deaths: 0, shieldsBroken: 0, archersDown: 0, heavyBlocked: 0, amuletsUsed: 0, time: 0 });
  SB.time = 0;
  SB.firedLog = [];
  SB.focusT = 0;
  SB.hitstop = 0;

  // ================= 世界（ステージの作りはファイルごとに分けている） =================
  const world = (G.world = { groundY: () => 0, corridor: () => [-35, 35], zMin: -44, zMax: 35, solids: [], boxes: [], camBlockers: [], plats: [], sections: [], checkpoints: [], house: null, launchers: [], start: { x: 0, z: 8, yaw: 0 } });
  const statics = [], archers = [], arrows = [], hazards = [], worldStuck = [], debris = [], wobbles = [];
  const _t1 = new V3(), _t2 = new V3(), _t3 = new V3();
  const treeGeo = { c1: new THREE.ConeGeometry(1.6, 3.6, 6), c2: new THREE.ConeGeometry(1.2, 2.6, 6), trunk: new THREE.CylinderGeometry(0.22, 0.3, 1.4, 5) };
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const fenceGeo = { post: new THREE.BoxGeometry(0.16, 1.1, 0.16) };
  // CC0 素材（Kenney）。読み込めなかったときは null で、今までの箱や円すいの形を使う
  const AS = SB.Assets && SB.Assets.has('wall') ? SB.Assets : null;
  const batches = {};
  const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });
  const lin = (h, s, l, c) => (c || new THREE.Color()).setHSL(h, s, l).convertSRGBToLinear();
  let _cliffMat = null;
  const cliffMat = () => _cliffMat || (_cliffMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));

  const W = {
    setGround(fn) { world.groundY = fn; },
    setCorridor(fn) { world.corridor = fn; },
    setBounds(zMin, zMax) { world.zMin = zMin; world.zMax = zMax; },
    setStart(x, z, yaw) { world.start = { x, z, yaw: yaw || 0 }; },
    addSection(z, label) { world.sections.push({ z, label }); },
    setHouse(h) { world.house = h; },
    // 物理の箱（opts.mesh に色を渡すと見た目も作る）
    addStatic(pos, half, kind, opts) {
      opts = opts || {};
      statics.push(P.box(pos, opts.quat || null, half.x, half.y, half.z, { motion: 'static', kind: kind || 'stone', friction: 0.8 }));
      if (opts.mesh) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), opts.mesh);
        m.position.set(pos.x, pos.y, pos.z); if (opts.quat) m.quaternion.copy(opts.quat);
        m.castShadow = opts.shadow !== false; m.receiveShadow = true; scene.add(m);
        if (opts.camBlock) world.camBlockers.push(m);
        return m;
      }
      return null;
    },
    // 範囲で指定する箱。kind があれば矢が当たる、solid なら主人公が通れない、camBlock ならカメラがめり込まない
    addBlock(x0, x1, y0, y1, z0, z1, mat, kind, solid, camBlock) {
      const pos = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, half = { x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 };
      let m = null;
      if (kind) m = W.addStatic(pos, half, kind, { mesh: mat, camBlock });
      else if (mat) {
        m = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), mat);
        m.position.set(pos.x, pos.y, pos.z); m.receiveShadow = true; m.castShadow = true; scene.add(m);
        if (camBlock) world.camBlockers.push(m);
      }
      if (solid) world.boxes.push({ x0, x1, z0, z1, y0, y1 });
      return m;
    },
    addSolidCircle(x, z, r) { world.solids.push({ x, z, r }); },
    battlements(a, b, y, c, axis) {
      const geo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
      for (let p = Math.min(a, b) + 0.6; p < Math.max(a, b); p += 1.6) {
        const m = new THREE.Mesh(geo, M.stoneLight); m.castShadow = true;
        if (axis === 'x') m.position.set(p, y + 0.4, c); else m.position.set(c, y + 0.4, p);
        scene.add(m);
      }
    },
    decoTree(x, z, s, rnd, y) {
      if (AS) {
        // 素材の木（同じ形はまとめて 1 回で描く）。高さはだいたい 5.4m × s
        const r = rnd(), name = r < 0.22 ? 'pineA' : r < 0.4 ? 'pineB' : r < 0.55 ? 'pineC' : r < 0.68 ? 'pineD' : r < 0.78 ? 'pineRound' : r < 0.86 ? 'pineTall' : r < 0.94 ? 'treeDefault' : 'treeOak';
        const k = (5.4 * s / AS.size(name)[1]) * (0.9 + rnd() * 0.25);
        W.batch(name, { x, y: (y || 0) - 0.05, z, s: k, ry: rnd() * 6.28 });
        return null;
      }
      const t = new THREE.Group();
      const tr = new THREE.Mesh(treeGeo.trunk, M.trunk); tr.position.y = 0.7;
      const l1 = new THREE.Mesh(treeGeo.c1, rnd() < 0.5 ? M.leaf : M.leaf2); l1.position.y = 2.8;
      const l2 = new THREE.Mesh(treeGeo.c2, rnd() < 0.3 ? M.leafDark : M.leaf2); l2.position.y = 4.2;
      t.add(tr, l1, l2); t.scale.setScalar(s); t.position.set(x, y || 0, z); t.rotation.y = rnd() * 6;
      t.traverse((o) => { o.castShadow = true; });
      scene.add(t); return t;
    },
    // 森の木（幹に矢が刺さる・通れない）
    addTree(x, z, y, s, rnd) {
      W.decoTree(x, z, s, rnd, y);
      statics.push(P.box({ x, y: y + 1.6 * s, z }, null, 0.25 * s, 1.6 * s, 0.25 * s, { motion: 'static', kind: 'wood' }));
      world.solids.push({ x, z, r: 0.45 * s });
    },
    decoRock(x, y, z, s, rnd) {
      if (AS) {
        const r = rnd(), name = r < 0.35 ? 'rockTallE' : r < 0.55 ? 'rockTallA' : r < 0.75 ? 'rockLargeC' : r < 0.9 ? 'rockLargeA' : 'rockSmallA';
        const sz = AS.size(name), k = (2 * s / Math.max(sz[0], sz[2])) * (0.85 + rnd() * 0.3);
        W.batch(name, { x, y: y - 0.05, z, s: k, ry: rnd() * 6.28 });
        return null;
      }
      const m = new THREE.Mesh(rockGeo, M.rock);
      m.scale.set(s * (1 + rnd()), s * 0.7, s); m.position.set(x, y + s * 0.2, z); m.rotation.y = rnd() * 6;
      m.castShadow = m.receiveShadow = true; scene.add(m); return m;
    },
    fence(x0, z0, x1, z1, y) {
      y = y || 0;
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 3));
      const railGeo = new THREE.BoxGeometry(0.08, 0.1, len / n);
      for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * (i / n), z = z0 + (z1 - z0) * (i / n);
        const p = new THREE.Mesh(fenceGeo.post, M.woodDark); p.position.set(x, y + 0.55, z); p.castShadow = true; scene.add(p);
        if (i < n) for (const yy of [0.45, 0.85]) {
          const r = new THREE.Mesh(railGeo, M.wood);
          r.position.set(x + (x1 - x0) / n / 2, y + yy, z + (z1 - z0) / n / 2); r.rotation.y = Math.atan2(x1 - x0, z1 - z0); scene.add(r);
        }
      }
    },
    // ---- 素材を使う部品 ----
    // 飾りをためておき、最後に flush() で形ごとに 1 つの InstancedMesh にする
    batch(name, t) { (batches[name] = batches[name] || []).push(t); },
    flush() {
      // 草むらと茂みは影を落とさない（数が多いので軽くする）
      Object.keys(batches).forEach((name) => { const im = AS && AS.many(name, batches[name], { shadow: !/^(grass|bush)/.test(name) }); if (im) scene.add(im); });
      Object.keys(batches).forEach((k) => delete batches[k]);
    },
    // 当たり判定だけの箱（見た目は別に作る）。solid なら通れない、camBlock ならカメラがめり込まない
    hitBox(x0, x1, y0, y1, z0, z1, kind, solid, camBlock, info) { // info: 対戦の配置で使う { noPlace: 上に置けない, top: 床の高さの差 }
      const pos = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, half = { x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 };
      if (kind) W.addStatic(pos, half, kind);
      if (solid) world.boxes.push({ x0, x1, z0, z1, y0, y1 });
      if (camBlock) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), hiddenMat);
        m.position.set(pos.x, pos.y, pos.z); if (info) Object.assign(m.userData, info); scene.add(m); world.camBlockers.push(m);
      }
    },
    // 城壁: 当たり判定は箱、見た目は Kenney の城壁の部品を長い方向に並べる（上に狭間つき。通路の高さ ≈ y1）
    castleWall(x0, x1, y0, y1, z0, z1, opts) {
      opts = opts || {};
      W.hitBox(x0, x1, y0, y1, z0, z1, 'stone', opts.solid !== false, true);
      if (!AS) { W.addBlock(x0, x1, y0, y1, z0, z1, M.stone, null, false, false); W.battlements(x0, x1, y1, (z0 + z1) / 2, 'x'); return; }
      const alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, T = alongX ? z1 - z0 : x1 - x0, H = y1 - y0;
      // 高い壁は段に積む（1 段をそのまま縦にのばすと狭間が大きくなりすぎる）。下の段の狭間は上の段の中にかくれる
      const U = 2.5, rows = Math.max(1, Math.round(H / (1.01 * U))), n = Math.max(1, Math.round(L / Math.min(4, Math.max(2.4, U * 1.2)))), w = L / n, sy = H / rows / 1.01;
      for (let i = 0; i < n; i++) {
        const c = (alongX ? x0 : z0) + w * (i + 0.5);
        const name = opts.pillars && i % opts.pillars === opts.pillars - 1 ? 'wallPillar' : 'wall';
        for (let r = 0; r < rows; r++) {
          const nm = r === rows - 1 ? name : 'wall', yy = y0 + r * sy * 1.01;
          // 下の段ほどほんの少し薄くする（面が重なってちらつくのを防ぐ。下の段の狭間は上の段の中にかくれる）
          const tz = T * (1 - 0.012 * (rows - 1 - r)), tw = w * (1 - 0.004 * (rows - 1 - r));
          if (alongX) W.batch(nm, { x: c, y: yy, z: (z0 + z1) / 2, sx: tw, sy, sz: tz });
          else W.batch(nm, { x: (x0 + x1) / 2, y: yy, z: c, sx: tw, sy, sz: tz, ry: Math.PI / 2 });
        }
      }
    },
    // 石の塔（四角）: 土台・中段・てっぺん（狭間）を積む。射手は y1 に立てる
    stoneTower(x0, x1, y0, y1, z0, z1, opts) {
      opts = opts || {};
      W.hitBox(x0, x1, y0, y1, z0, z1, 'stone', true, true, opts.roof ? { noPlace: true } : null);
      if (!AS) { W.addBlock(x0, x1, y0, y1, z0, z1, M.stoneLight, null, false, false); return; }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = x1 - x0, sz = z1 - z0, H = y1 - y0;
      const rows = Math.max(1, Math.round(H / Math.max(sx, sz))), hr = H / rows;
      for (let r = 0; r < rows; r++) W.batch(r === 0 ? 'towerBase' : r === rows - 1 ? 'towerMidWindows' : 'towerMid', { x: cx, y: y0 + r * hr, z: cz, sx: sx * (r ? 1.075 : 1), sy: hr / 1.01, sz: sz * (r ? 1.075 : 1) });
      if (opts.roof) W.batch(opts.roof, { x: cx, y: y1 - 0.05, z: cz, sx: sx * 1.1, sy: sx * 1.1, sz: sz * 1.1 });
      else W.batch('towerTop', { x: cx, y: y1 - 0.05, z: cz, sx: sx * 1.05, sy: 2.6, sz: sz * 1.05 });
    },
    // 城下町の家（通りにそって長い、奥行き 1 マスの家）。1 階は石、上の階は木組み、上に 1 マスごとの切妻屋根
    // face: 通りの側（1 = +x 側が通り、-1 = -x 側が通り）。floors: 階の数
    // opts.flat: このマスの屋根を平らな屋上（手すりつき）にする z のリスト。屋上の床の高さは y + 3.1 × 階の数 + 0.12
    townHouse(x0, x1, z0, z1, y, floors, face, rnd, opts) {
      const u = x1 - x0, n = Math.max(1, Math.round((z1 - z0) / u)), L = (z1 - z0) / n, fh = 3.1, H = fh * floors, rh = u * 0.62;
      const flatList = (opts && opts.flat) || [], isFlat = (i) => flatList.some((fz) => Math.abs(fz - (z0 + L * (i + 0.5))) < L / 2);
      W.hitBox(x0, x1, y, y + H, z0, z1, 'stone', true, true, { top: 0.12 });
      // 切妻の屋根の当たり判定（続いているマスはひとつの箱に）
      for (let i = 0; i < n; ) { if (isFlat(i)) { i++; continue; } let j = i; while (j + 1 < n && !isFlat(j + 1)) j++; W.hitBox(x0, x1, y + H, y + H + rh * 0.6, z0 + L * i, z0 + L * (j + 1), 'stone', true, true, { noPlace: true }); i = j + 1; }
      if (!AS) { W.addBlock(x0, x1, y, y + H, z0, z1, M.plaster, null, false, false); return; }
      const cx = (x0 + x1) / 2, front = face > 0 ? 0 : Math.PI, back = face > 0 ? Math.PI : 0;
      for (let f = 0; f < floors; f++) {
        const yy = y + f * fh, stone = f === 0;
        for (let i = 0; i < n; i++) {
          const zc = z0 + L * (i + 0.5);
          const fName = stone ? (i === Math.floor(n / 2) ? 'tDoorRound' : 'tWinStone') : (rnd() < 0.65 ? 'tWoodWin' : 'tWoodCross');
          W.batch(fName, { x: cx, y: yy, z: zc, sx: u, sy: fh, sz: L, ry: front });
          W.batch(stone ? 'hWall' : (rnd() < 0.5 ? 'tWood' : 'tWoodWin'), { x: cx, y: yy, z: zc, sx: u, sy: fh, sz: L, ry: back });
        }
        // 両はし（妻側）
        W.batch(stone ? 'hWall' : 'tWoodWin', { x: cx, y: yy, z: z0 + u / 2, sx: u, sy: fh, sz: u, ry: Math.PI / 2 });
        W.batch(stone ? 'hWall' : 'tWoodWin', { x: cx, y: yy, z: z1 - u / 2, sx: u, sy: fh, sz: u, ry: -Math.PI / 2 });
      }
      // 屋根は 1 マスごとの切妻（妻側が通りを向く）。平らな屋上のマスは板の床＋まわりに手すり
      for (let i = 0; i < n; i++) {
        const zc = z0 + L * (i + 0.5);
        if (!isFlat(i)) { W.batch('hRoof', { x: cx, y: y + H, z: zc, sx: u, sy: rh / 0.57, sz: L }); continue; }
        W.batch('roofFlat', { x: cx, y: y + H, z: zc, sx: u * 1.04, sy: 1, sz: L });
        const fy = y + H + 0.12;
        W.batch('balconyFence', { x: cx, y: fy, z: zc, sx: u, sy: 0.9, sz: L, ry: back });
        W.batch('balconyFence', { x: cx, y: fy, z: zc, sx: u, sy: 0.9, sz: L, ry: front });
        if (i === 0 || !isFlat(i - 1)) W.batch('balconyFence', { x: cx, y: fy, z: zc - L / 2 + u / 2, sx: u, sy: 0.9, sz: u, ry: Math.PI / 2 });
        if (i === n - 1 || !isFlat(i + 1)) W.batch('balconyFence', { x: cx, y: fy, z: zc + L / 2 - u / 2, sx: u, sy: 0.9, sz: u, ry: -Math.PI / 2 });
      }
      const chz = z0 + L * 0.5 + rnd() * (z1 - z0 - L);
      if (rnd() < 0.6 && !flatList.some((fz) => Math.abs(fz - chz) < L)) W.batch('hChimney', { x: cx, y: y + H + rh * 0.3, z: chz, s: u * 0.55, ry: face > 0 ? 0 : Math.PI });
    },
    // 岩の崖: 当たり判定は箱。見た目は、通路側の面をでこぼこにした岩肌（地層の色の帯）＋上は草
    cliff(x0, x1, y0, y1, z0, z1, axis, sign, rnd) {
      W.hitBox(x0, x1, y0, y1, z0, z1, 'stone', false, true);
      const IN = 0.45; // 見た目の面は当たり判定より少し奥（でこぼこがはみ出さないように）
      const b = { x0, x1, z0, z1 };
      if (axis === 'x') { if (sign > 0) b.x1 -= IN; else b.x0 += IN; } else { if (sign > 0) b.z1 -= IN; else b.z0 += IN; }
      const body = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, y1 - y0, b.z1 - b.z0), [M.cliffDark, M.cliffDark, M.grass, M.cliffDark, M.cliffDark, M.cliffDark]);
      body.position.set((b.x0 + b.x1) / 2, (y0 + y1) / 2, (b.z0 + b.z1) / 2); body.receiveShadow = true; scene.add(body);
      // でこぼこの面（頂点を外へずらす。上の段は少し内側に倒して草のふちを作る）
      const face = axis === 'x' ? (sign > 0 ? x1 : x0) : (sign > 0 ? z1 : z0);
      const a0 = axis === 'x' ? z0 : x0, a1 = axis === 'x' ? z1 : x1, L = a1 - a0, H = y1 - y0;
      const nu = Math.max(2, Math.round(L / 1.7)), nv = Math.max(2, Math.round(H / 1.35));
      const grid = [];
      for (let j = 0; j <= nv; j++) {
        const row = [];
        for (let i = 0; i <= nu; i++) {
          const u = a0 + (L * i) / nu + (i > 0 && i < nu ? (rnd() - 0.5) * 0.9 : 0), v = y0 + (H * j) / nv + (j > 0 && j < nv ? (rnd() - 0.5) * 0.6 : 0);
          const edge = i === 0 || i === nu;
          let d = edge ? IN * 0.5 : IN * (0.15 + rnd() * 0.85);
          if (j === nv) d = IN * 0.1;
          const p = face - sign * (IN - d);
          row.push(axis === 'x' ? new THREE.Vector3(p, v, u) : new THREE.Vector3(u, v, p));
        }
        grid.push(row);
      }
      const pos = [], col = [], c = new THREE.Color();
      const band = (y) => { const t = Math.sin(y * 1.3) * 0.5 + Math.sin(y * 0.47 + 1.3) * 0.5; return 0.36 + t * 0.05; };
      const push = (p, cc) => { pos.push(p.x, p.y, p.z); col.push(cc.r, cc.g, cc.b); };
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const p00 = grid[j][i], p10 = grid[j][i + 1], p01 = grid[j + 1][i], p11 = grid[j + 1][i + 1];
        const top = j === nv - 1;
        for (const tri of [[p00, p10, p11], [p00, p11, p01]]) {
          const yc = (tri[0].y + tri[1].y + tri[2].y) / 3;
          if (top && rnd() < 0.5) lin(0.24, 0.32, 0.3 + rnd() * 0.05, c); else lin(0.08 + rnd() * 0.02, 0.1 + rnd() * 0.06, band(yc) + (rnd() - 0.5) * 0.06, c);
          // 面が外を向くように並びを決める
          const ok = (axis === 'z') === (sign > 0);
          if (ok) { push(tri[0], c); push(tri[1], c); push(tri[2], c); } else { push(tri[0], c); push(tri[2], c); push(tri[1], c); }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, cliffMat()); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    },
    // 素材をひとつ置く（見た目だけ）。fit: [幅, 高さ, 奥行き] に合わせる（どれか null なら縦横比を保つ）
    prop(name, x, y, z, ry, fit) {
      if (!AS || !AS.has(name)) return null;
      const sz = AS.size(name); let s = 1;
      if (Array.isArray(fit)) { const k = fit.map((v, i) => (v == null ? null : v / sz[i])).filter((v) => v != null); s = k.length ? Math.min.apply(null, k) : 1; }
      else if (fit) s = fit;
      const m = AS.mesh(name, { scale: s, rotY: ry || 0 }); m.position.set(x, y, z); scene.add(m); return m;
    },
    addArcher(spec) { return buildArcher(spec); },
    addCheckpoint(spec) { return buildCheckpoint(spec); },
    addLauncher(spec) { world.launchers.push(Object.assign({ timer: 2, count: 0 }, spec)); },
  };

  // ================= 人の形（素材のキャラ。読み込めなければ箱の人） =================
  const CH = SB.Chars && SB.Chars.has('knight') && SB.Chars.has('soldier') ? SB.Chars : null;
  const dummyParts = () => ({ legL: new THREE.Group(), legR: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), cloth: [], hood: null });
  const linOf = (hex, mul) => { const c = new THREE.Color(hex); return [c.r * (mul || 1), c.g * (mul || 1), c.b * (mul || 1)]; };
  function makeHeroPerson() {
    if (!CH) return G.makePerson({ tunic: M.tunic });
    // 騎士: 鎧は明るい鋼の色、飾りの羽は主人公の青
    const ch = CH.make('knight', { height: 1.8, tag: 'hero', colors: { Armor: linOf(0x9aa3ad), Armor_Dark: linOf(0x4a525c), Detail: linOf(0x6b4425), Red: linOf(0x2f6fd0), Skin: linOf(0x2a2a2a) } });
    return { group: ch.group, parts: dummyParts(), ch };
  }
  function makeArcherPerson() {
    if (!CH) return G.makePerson({ tunic: M.tunic, hood: M.woodDark });
    const ch = CH.make('soldier', { height: 1.72, tag: 'soldier' });
    return { group: ch.group, parts: dummyParts(), ch };
  }

  // ================= 塔 =================
  // 戻り値: あとで取りのぞくための情報（対戦の配置で使う）
  function buildTowerAt(x, z, gy, h) {
    const hs = [], sols = [], sBox = (p, a, b, c) => { const s = P.box(p, null, a, b, c, { motion: 'static', kind: 'wood' }); statics.push(s); hs.push(s); };
    const g = new THREE.Group(); g.position.set(x, gy, z);
    const legGeo = new THREE.BoxGeometry(0.26, h, 0.26);
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const l = new THREE.Mesh(legGeo, M.woodDark); l.position.set(lx, h / 2, lz); l.castShadow = true; g.add(l);
      sBox({ x: x + lx, y: gy + h / 2, z: z + lz }, 0.13, h / 2, 0.13);
      const so = { x: x + lx, z: z + lz, r: 0.45 }; world.solids.push(so); sols.push(so);
    }
    const n = Math.max(1, Math.floor(h / 3));
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) * (h / n);
      for (const [rx, rz, ry] of [[0, -1, 0], [0, 1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.1), M.wood);
        b.position.set(rx, y, rz); b.rotation.y = ry; b.rotation.z = (i % 2 ? 1 : -1) * 0.5; g.add(b);
      }
    }
    const plat = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.3, 2.7), M.plank);
    plat.position.y = h - 0.15; plat.castShadow = plat.receiveShadow = true; g.add(plat);
    sBox({ x, y: gy + h - 0.15, z }, 1.35, 0.15, 1.35);
    scene.add(g); g.updateMatrixWorld(true); world.plats.push(plat);
    return { g, hs, sols, plat };
  }

  // ================= 射手 =================
  const typeMats = {};
  function typeKeyOf(a) { return ARCHER_TYPES[a.type] ? a.type : 'normal'; }
  const typeOf = (a) => CFG.types[typeKeyOf(a)] || ARCHER_TYPES[typeKeyOf(a)].fixed;
  function buildArcher(spec) {
    const gy = world.groundY(spec.x, spec.z);
    const y = spec.y != null ? spec.y : gy + (spec.tower || 0);
    const tw = spec.tower ? buildTowerAt(spec.x, spec.z, gy, spec.tower) : null;
    const person = makeArcherPerson();
    const root = new THREE.Group(); root.position.set(spec.x, y, spec.z);
    const body = new THREE.Group(); body.add(person.group); root.add(body);
    const bow = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.025, 4, 14, Math.PI), M.woodDark); arc.rotation.z = -Math.PI / 2; bow.add(arc);
    const strGeo = new THREE.BufferGeometry(); strGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.55, 0, 0, 0, 0, 0, -0.55, 0], 3));
    const string = new THREE.Line(strGeo, new THREE.LineBasicMaterial({ color: 0xeeeeee })); bow.add(string);
    const nock = G.buildArrowMesh(); nock.scale.setScalar(0.9); nock.visible = false; bow.add(nock);
    bow.rotation.y = Math.PI / 2; bow.position.set(-0.08, 1.36, -0.55);
    if (person.ch) { person.group.updateMatrixWorld(true); const sy = person.group.worldToLocal(person.ch.boneWorld('UpperArmL', _t1)).y; bow.position.set(-0.12, sy - 0.08, -0.62); }
    person.group.add(bow);
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(HEAVY.rock.r, 0), M.rock); rock.visible = false; rock.castShadow = true;
    if (!(person.ch && person.ch.attach('FistR', rock))) { person.parts.armR.add(rock); rock.position.set(0, -0.7, 0); }
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTex(), color: 0xff6a3a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glint.position.set(0, 1.4, -0.6); glint.scale.setScalar(0.01); person.group.add(glint);
    const siegeType = ARCHER_TYPES[spec.type] && ARCHER_TYPES[spec.type].siege ? spec.type : null;
    let machine = null;
    if (siegeType) { machine = buildSiege(siegeType); body.add(machine.group); person.group.position.set(ARCHER_TYPES[siegeType].trap ? 2.0 : 1.1, 0, 1.0); }
    scene.add(root);
    const a = {
      machine, aimLine: null, marker: null, tw, placed: !!spec.placed, off: false, tgt: null, aimP: null, ctl: false, manual: false, np: null, hitAr: [],
      id: spec.id, type: spec.type || 'normal', label: spec.label || spec.id,
      x: spec.x, y, z: spec.z, pursuer: spec.pursuer || null, spawned: !spec.pursuer, home: { x: spec.x, y, z: spec.z },
      root, body, person, bow, string, nock, glint, rock, state: 'idle', timer: 1.2 + Math.random() * 1.2, drawT: 0, pull: 0, burstLeft: 0,
      alive: true, deadT: 0, fallAxis: new V3(1, 0, 0), typeKey: null, h: null,
    };
    a.h = P.capsule({ x: a.x, y: a.y + 0.85, z: a.z }, 0.55, 0.3, { motion: 'kinematic', layer: P.L.ACTOR, kind: 'archer', ref: a });
    if (!a.spawned) root.visible = false;
    applyArcherType(a);
    archers.push(a);
    return a;
  }
  // 兵器の見た目（素材が読み込めたら SB.Assets の形に差しかえる）
  function buildSiege(kind) {
    const g = new THREE.Group(), box = (w, h, d, m, x, y, z) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); me.castShadow = true; g.add(me); return me; };
    const parts = { group: g, kind };
    if (ARCHER_TYPES[kind].trap) {
      // 坂道の仕掛け: 台の上の丸太の山・大岩。転がすと、少しの間 台が空になる
      const load = new THREE.Group(); g.add(load); parts.load = load;
      if (kind === 'logTrap') {
        box(3.4, 0.25, 1.9, M.woodDark, 0, 0.12, 0);
        for (const [y, z] of [[0.62, -0.45], [0.62, 0.45], [1.32, 0]]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 3.0, 9), M.wood); lg.rotation.z = Math.PI / 2; lg.position.set(0, y, z); lg.castShadow = true; load.add(lg); }
      } else {
        box(2.2, 0.25, 2.2, M.woodDark, 0, 0.12, 0); for (const x of [-1, 1]) box(0.2, 0.9, 2.2, M.wood, x, 0.5, 0);
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(HEAVY.boulder.r, 1), M.stoneDark); b.position.y = 1.05; b.castShadow = true; load.add(b);
      }
      return parts;
    }
    const AS = SB.Assets, S = 2.2, RY = Math.PI / 2; // Kenney の兵器は +x が正面なので、-z（ゲームの正面）に向ける
    if (AS && AS.has('ballista') && AS.has('catapult')) {
      parts.asset = true;
      if (kind === 'ballista') {
        AS.mesh('ballista', { scale: S, rotY: RY, parent: g });
        parts.bolt = AS.mesh('ballistaBolt', { scale: S, rotY: RY, parent: g });
      } else {
        AS.mesh('catapult', { scale: S, rotY: RY, parent: g });
        // 腕は回転の中心（素材の pivot）を原点にした入れ物の中に入れ、x 軸のまわりに回す
        const pv = AS.info('catapultArm').pivot || [0.42, 0.18, 0];
        const arm = new THREE.Group(); arm.position.set(pv[2] * S, pv[1] * S, -pv[0] * S); g.add(arm);
        const am = AS.mesh('catapultArm', { scale: S, rotY: RY, parent: arm }); am.position.set(-pv[2] * S, -pv[1] * S, pv[0] * S);
        const cup = new THREE.Mesh(new THREE.IcosahedronGeometry(HEAVY.catRock.r * 0.8, 0), M.rock); cup.castShadow = true;
        cup.position.set(0, 0.12 * S + 0.35, 1.3 * S); arm.add(cup);
        parts.arm = arm; parts.load = cup;
      }
      return parts;
    }
    if (kind === 'ballista') {
      box(1.4, 0.3, 2.4, M.woodDark, 0, 0.5, 0); box(0.25, 0.9, 0.25, M.woodDark, 0, 0.9, 0.3);
      box(0.3, 0.2, 2.6, M.wood, 0, 1.3, -0.3); box(2.8, 0.16, 0.2, M.wood, 0, 1.3, -1.3);
      const bolt = G.buildArrowMesh(); bolt.scale.set(2.4, 2.4, 2.2); bolt.position.set(0, 1.45, -0.6); g.add(bolt); parts.bolt = bolt;
    } else {
      box(1.8, 0.35, 2.6, M.woodDark, 0, 0.6, 0); box(0.2, 1.6, 0.2, M.wood, -0.7, 1.4, 0.2); box(0.2, 1.6, 0.2, M.wood, 0.7, 1.4, 0.2); box(1.6, 0.2, 0.2, M.wood, 0, 2.1, 0.2);
      for (const [x, z] of [[-0.95, -0.9], [0.95, -0.9], [-0.95, 0.9], [0.95, 0.9]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 10), M.woodDark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.45, z); g.add(w); }
      const arm = new THREE.Group(); arm.position.set(0, 0.9, 0.6); g.add(arm);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 3.0), M.wood); beam.position.set(0, 0, -1.3); beam.castShadow = true; arm.add(beam);
      const cup = new THREE.Mesh(new THREE.IcosahedronGeometry(HEAVY.catRock.r, 0), M.rock); cup.position.set(0, 0.5, -2.7); arm.add(cup);
      parts.arm = arm; parts.load = cup;
    }
    return parts;
  }
  function applyArcherType(a) {
    const k = typeKeyOf(a);
    if (a.typeKey === k) return;
    a.typeKey = k;
    const t = ARCHER_TYPES[k];
    if (!typeMats[k]) typeMats[k] = { tunic: G.lam(t.tunic), hood: G.lam(t.hood) };
    if (a.person.ch) a.person.ch.paint('soldier-' + k, { Main: linOf(t.tunic), Helmet: linOf(t.hood), DarkGreen: linOf(t.hood, 0.7) });
    a.person.parts.cloth.forEach((m) => { m.material = typeMats[k].tunic; });
    if (a.person.parts.hood) a.person.parts.hood.material = typeMats[k].hood;
    a.bow.visible = !t.weapon;
    if (t.bow) a.bow.scale.setScalar(t.bow);
    a.glint.material.color.setRGB(t.ind[0] / 255, t.ind[1] / 255, t.ind[2] / 255);
    a.person.parts.armL.rotation.x = t.weapon === 'rock' ? 0.3 : Math.PI / 2;
  }

  // ================= チェックポイント（光る台） =================
  let spareTemplate = null;
  function buildCheckpoint(spec) {
    const y = world.groundY(spec.x, spec.z);
    const g = new THREE.Group(); g.position.set(spec.x, y, spec.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 0.18, 10), M.stone); base.position.y = 0.09; base.receiveShadow = true; g.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.05, 6, 40), new THREE.MeshBasicMaterial({ color: spec.offer ? 0x9fe0ff : 0xffd36a, transparent: true, opacity: 0.8 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; g.add(ring);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 0.12), M.woodDark); rack.position.set(-2.0, 0.65, 0.3); g.add(rack);
    let crystal = null;
    if (spec.offer) {
      crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: 0x9fe0ff }));
      crystal.position.set(0, 1.6, 0); g.add(crystal);
    }
    scene.add(g);
    const cp = { id: spec.id, x: spec.x, z: spec.z, y, offer: !!spec.offer, label: spec.label || spec.id, start: !!spec.start, claimed: false, group: g, ring, crystal, spare: null };
    world.checkpoints.push(cp);
    return cp;
  }

  // ================= 主人公 =================
  const player = {
    pos: new V3(), vel: new V3(), knock: new V3(), yaw: 0, h: null,
    dead: false, deadT: 0, fallAxis: new V3(1, 0, 0), cause: '',
    guardHeld: false, guardT: 0, guardStart: -9, parryUntil: -9, walk: 0,
    respawnCP: null, insideCP: null, stuckArrows: [],
    dodgeT: 0, dodgeV: new V3(), dodgeCd: 0, bashT: 0, bashCd: 0, focusCd: 0, amulets: 0, invT: 0, mendT: 0,
  };
  const view = { yaw: 0, pitch: 0.08 };
  const hero = makeHeroPerson();
  scene.add(hero.group);

  // ================= 盾 =================
  const shield = { h: null, broken: false, damage: 0, r: BASE_R, pos: new V3(), quat: new Q(), normal: new V3(0, 0, -1), stuck: [], cracks: [], localM: null };
  const LK = SB.Look, FACE_R = LK.FACE_R;
  let heroLook = LK.base('p0');
  const face = LK.faceTexture(), faceTex = face.t;
  const shieldMats = [M.metalDark, new THREE.MeshLambertMaterial({ map: faceTex }), M.wood];
  shield.group = new THREE.Group(); scene.add(shield.group);
  shield.visual = LK.shieldMesh(heroLook.shape, shieldMats); shield.group.add(shield.visual); // 大きさは visual だけを変える（刺さった矢はゆがませない）
  spareTemplate = LK.shieldMesh(heroLook.shape, shieldMats);
  const shieldHP = () => A.shieldHP(CFG.shieldHP);
  const shieldUsed = () => shield.stuck.length + shield.damage;
  const parryWindow = () => A.parryWindow(CFG.parryWindow);

  function drawShieldFace() {
    const x = face.x, Wd = 256;
    LK.paintFace(x, heroLook);
    const dmg = Math.min(1, shieldUsed() / Math.max(1, shieldHP()));
    if (dmg > 0) { x.fillStyle = `rgba(30,15,5,${dmg * 0.35})`; x.fillRect(0, 0, Wd, Wd); }
    x.lineCap = 'round'; x.strokeStyle = 'rgba(20,8,0,0.9)'; x.lineWidth = 2.4;
    shield.cracks.forEach((c) => c.forEach((line) => { x.beginPath(); x.moveTo(line[0][0], line[0][1]); for (let i = 1; i < line.length; i++) x.lineTo(line[i][0], line[i][1]); x.stroke(); }));
    faceTex.needsUpdate = true;
  }
  function addCrack(localPt) {
    const Wd = 256, r = FACE_R; // visual 側で拡大するので、模様は元の大きさで描く
    const sc = BASE_R / shield.r;
    const u = (localPt.z * sc) / (2 * r) + 0.5, v = (localPt.x * sc) / (2 * r) + 0.5;
    const cx = u * Wd, cy = (1 - v) * Wd;
    const lines = [], n = 2 + Math.floor(Math.random() * 3), len = 18 + 70 * Math.min(1, shieldUsed() / Math.max(1, shieldHP()));
    for (let i = 0; i < n; i++) {
      let a = Math.random() * Math.PI * 2, px = cx, py = cy; const pts = [[px, py]];
      for (let k = 0; k < 5; k++) { a += (Math.random() - 0.5) * 0.9; px += Math.cos(a) * len / 5; py += Math.sin(a) * len / 5; pts.push([px, py]); }
      lines.push(pts);
    }
    shield.cracks.push(lines);
  }

  const _m4 = new THREE.Matrix4();
  function basisQuat(n, ref, out) {
    const z = _t1.copy(ref).addScaledVector(n, -n.dot(ref));
    if (z.lengthSq() < 1e-4) z.set(0, 0, 1).addScaledVector(n, -n.z);
    z.normalize();
    const xx = _t2.crossVectors(n, z).normalize();
    _m4.makeBasis(xx, n, z);
    return out.setFromRotationMatrix(_m4);
  }
  const _gp = new V3(), _rp = new V3(), _gq = new Q(), _rq = new Q(), _dir = new V3(), _f = new V3(), _r = new V3(), _n = new V3(), _q2 = new Q();
  // 人 p（pos・yaw・guardT・bashT）が dir の向きへ構えたときの盾の位置と向きを s（pos・quat・normal）に入れる
  function poseShield(p, dir, s) {
    const bashing = p.bashT > 0;
    const k = bashing ? 1 : G.smooth(p.guardT);
    const reach = 0.56 + (bashing ? 0.38 * Math.sin(Math.min(1, (0.28 - p.bashT) / 0.28) * Math.PI) : 0);
    _gp.copy(p.pos).add(_t1.set(0, CHEST_Y, 0)).addScaledVector(dir, reach);
    G.fwd(p.yaw, _f);
    basisQuat(dir, Math.abs(dir.y) > 0.9 ? _f : UP, _gq);
    G.rightOf(p.yaw, _r);
    _rp.copy(p.pos).add(_t1.set(0, 1.0, 0)).addScaledVector(_r, -0.43).addScaledVector(_f, 0.12);
    _n.copy(_r).multiplyScalar(-0.85).addScaledVector(_f, 0.5).normalize();
    basisQuat(_n, UP, _rq);
    s.pos.lerpVectors(_rp, _gp, k);
    s.quat.slerpQuaternions(_rq, _gq, k);
    s.normal.set(0, 1, 0).applyQuaternion(s.quat);
  }
  function computeShieldPose() { viewDir(_dir); poseShield(player, _dir, shield); }
  function newShield() {
    shield.stuck.forEach((s) => removeArrow(s.ar));
    shield.stuck = []; shield.cracks = []; shield.damage = 0; shield.broken = false; shield.localM = null;
    computeShieldPose();
    shield.group.visible = true;
    shield.group.position.copy(shield.pos); shield.group.quaternion.copy(shield.quat);
    applyShieldSize(true);
    world.checkpoints.forEach((c) => { if (c.spare) c.spare.visible = false; });
    drawShieldFace();
    updateHUD();
  }
  // 大盾の能力で大きさが変わったら、物理の形を作り直す
  function applyShieldSize(force) {
    const r = A.shieldR();
    if (!force && Math.abs(r - shield.r) < 1e-6 && shield.h) return;
    shield.r = r;
    shield.visual.scale.set(r / BASE_R, 1, r / BASE_R);
    if (shield.broken) return;
    if (shield.h) P.remove(shield.h);
    shield.h = P.cylinder(shield.pos, shield.quat, SHIELD_HT, r, { motion: 'kinematic', layer: P.L.ACTOR, kind: 'shield', friction: 0.5, restitution: 0.3 });
  }

  // ================= 矢 =================
  function spawnArrow(from, vel, who, opts) {
    opts = opts || {};
    const dir = _t1.copy(vel).normalize();
    const q = new Q().setFromUnitVectors(ZAX, dir);
    const mesh = G.buildArrowMesh(); mesh.position.copy(from); mesh.quaternion.copy(q); scene.add(mesh);
    const ar = { ni: opts.ni || 0, ghost: false, mesh, state: 'fly', h: null, prevVel: vel.clone(), speed0: vel.length(), who: who || null, age: 0, looseT: 0, parried: false, returned: false, touchedShield: false, whooshed: false, trail: [], fire: !!opts.fire, burnT: 0, glow: null, bolt: !!opts.bolt, tipLen: opts.bolt ? G.ARROW_TIP * 2.2 : G.ARROW_TIP, half: opts.bolt ? [0.06, 0.06, 0.95] : [0.02, 0.02, 0.42], mass: opts.bolt ? 3 : 0.07 };
    if (ar.bolt) mesh.scale.set(2.4, 2.4, 2.2);
    if (ar.fire) {
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTex(), color: 0xff8a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      gl.position.set(0, 0, 0.42); gl.scale.setScalar(0.45); mesh.add(gl); ar.glow = gl;
    }
    ar.h = P.box(from, q, ar.half[0], ar.half[1], ar.half[2], { motion: 'dynamic', layer: P.L.ARROW, mass: ar.mass, fast: true, friction: 0.5, restitution: 0.25, angularDamping: 0.5, kind: 'arrow', ref: ar, vel });
    arrows.push(ar); stats.fired++;
    if (who) { SB.firedLog.push({ who: who.id, speed: ar.speed0, t: SB.time }); if (SB.firedLog.length > 500) SB.firedLog.shift(); }
    if (arrows.length > 170) { const old = arrows.find((a) => a.state === 'loose') || arrows.find((a) => a.state === 'fly'); if (old) removeArrow(old); }
    return ar;
  }
  function removeArrow(ar) {
    if (ar.h) { P.remove(ar.h); ar.h = null; }
    if (ar.pivot && ar.pivot.parent) ar.pivot.parent.remove(ar.pivot);
    if (ar.mesh.parent) ar.mesh.parent.remove(ar.mesh);
    ar.state = 'gone'; ar.burnT = 0;
  }
  function stickAt(ar, tip, dir, parent) {
    if (ar.h) { P.remove(ar.h); ar.h = null; }
    const pivot = new THREE.Object3D();
    pivot.position.copy(tip); pivot.quaternion.setFromUnitVectors(ZAX, dir);
    ar.mesh.position.set(0, 0, -ar.tipLen); ar.mesh.quaternion.identity();
    pivot.add(ar.mesh); scene.add(pivot);
    if (parent) parent.attach(pivot);
    ar.pivot = pivot; ar.state = 'stuck'; ar.trail.length = 0;
    wobbles.push({ obj: pivot, base: pivot.quaternion.clone(), t: 0, amp: 0.1 + Math.random() * 0.06 });
    return pivot;
  }
  function putOut(ar) { if (ar.glow) { ar.mesh.remove(ar.glow); ar.glow = null; } ar.fire = false; ar.burnT = 0; }
  // 刺さっていた矢を外して、落ちる物体にする
  function loosen(ar, vel) {
    const wp = new V3(), wq = new Q();
    ar.mesh.getWorldPosition(wp); ar.mesh.getWorldQuaternion(wq);
    scene.attach(ar.mesh); if (ar.pivot && ar.pivot.parent) ar.pivot.parent.remove(ar.pivot); ar.pivot = null;
    ar.h = P.box(wp, wq, ar.half[0], ar.half[1], ar.half[2], { motion: 'dynamic', layer: P.L.ARROW, mass: ar.mass, kind: 'arrow', ref: ar, vel, ang: { x: G.rnd(10), y: G.rnd(10), z: G.rnd(10) } });
    ar.state = 'loose'; ar.looseT = 0; ar.parried = true;
    putOut(ar);
    if (arrows.indexOf(ar) < 0) arrows.push(ar);
  }
  // 盾に刺さった矢を n 本落とす（盾の打ち・自己修復）
  function dropStuck(n, push) {
    let k = 0;
    while (shield.stuck.length && k < n) {
      const s = shield.stuck.shift(); k++;
      const v = _t3.copy(shield.normal).multiplyScalar(push || 2).add(_t2.set(G.rnd(2), 1.5, G.rnd(2))).add(player.vel);
      loosen(s.ar, { x: v.x, y: v.y, z: v.z });
    }
    if (k) { shield.cracks.splice(0, Math.min(k, shield.cracks.length)); drawShieldFace(); updateHUD(); }
    return k;
  }

  // ================= 重い物（石・丸太・大岩） =================
  const heavyGeo = {};
  function spawnHeavy(kind, pos, vel, who) {
    const H = HEAVY[kind];
    let mesh, h;
    if (kind === 'log') {
      const q = new Q().setFromAxisAngle(ZAX, Math.PI / 2);
      if (!heavyGeo.log) heavyGeo.log = [new THREE.CylinderGeometry(H.r, H.r, H.half * 2, 9), new THREE.CylinderGeometry(H.r * 0.7, H.r * 0.7, H.half * 2 + 0.02, 9)];
      mesh = new THREE.Mesh(heavyGeo.log[0], M.wood);
      mesh.add(new THREE.Mesh(heavyGeo.log[1], M.plank));
      mesh.quaternion.copy(q);
      h = P.cylinder(pos, q, H.half, H.r, { motion: 'dynamic', layer: P.L.DEBRIS, mass: H.mass, friction: 0.9, restitution: 0.1, angularDamping: 0.05, kind: 'heavy', vel, ang: { x: vel.z / H.r, y: 0, z: 0 } });
    } else {
      if (!heavyGeo[kind]) heavyGeo[kind] = new THREE.IcosahedronGeometry(H.r, kind === 'boulder' ? 1 : 0);
      mesh = new THREE.Mesh(heavyGeo[kind], kind === 'boulder' ? M.stoneDark : M.rock);
      h = P.sphere(pos, H.r, { motion: 'dynamic', layer: P.L.DEBRIS, mass: H.mass, friction: 0.8, restitution: 0.15, angularDamping: 0.05, kind: 'heavy', vel, ang: { x: G.rnd(6), y: G.rnd(6), z: G.rnd(6) } });
    }
    mesh.castShadow = true; mesh.position.copy(pos); scene.add(mesh);
    const hz = { kind, H, h, mesh, prevVel: new V3(vel.x, vel.y, vel.z), life: kind === 'rock' ? 8 : 22, hitCd: 0, who: who || null, landed: false, dead: false };
    h.ref = hz;
    hazards.push(hz);
    return hz;
  }
  function removeHazard(hz) { if (hz.h) { P.remove(hz.h); hz.h = null; } scene.remove(hz.mesh); hz.dead = true; dropMarker(hz.marker); hz.marker = null; }
  // カタパルトの岩が地面に落ちた: 土ぼこりと揺れ。近く（2.5m）にいると吹き飛ばされる（直撃は体に当たった扱いで倒れる）
  function catLanded(hz, ev) {
    hz.landed = true; dropMarker(hz.marker); hz.marker = null;
    const d = distTo(ev.p);
    fx.dust(ev.p, 30, 2.2); fx.stones(ev.p, 14);
    AU.rockHit(panOf(ev.p), Math.max(0.2, 1 - d / 40)); AU.rumble(panOf(ev.p), Math.max(0.1, 0.8 - d / 50));
    shake(Math.max(0, 0.45 - d * 0.02));
    if (d < 2.5 && !player.dead && !player.ghost) {
      _t1.set(player.pos.x - ev.p.x, 0, player.pos.z - ev.p.z); if (_t1.lengthSq() < 1e-4) _t1.set(0, 0, 1);
      player.knock.addScaledVector(_t1.normalize(), 6 * (1 - d / 2.5) + 2);
    }
  }

  // ================= ぶつかったときの処理 =================
  // 主人公の体・射手の体は「すり抜けて検知だけ」。射手の体は跳ね返した矢だけが当たる
  P.sensorFn = function (h1, h2) { return h1.kind === 'player' || h2.kind === 'player'; };
  P.rejectFn = function (h1, h2) {
    const ar1 = h1.kind === 'archer', ar2 = h2.kind === 'archer';
    if (ar1 || ar2) { const o = ar1 ? h2 : h1; return !(o.kind === 'arrow' && o.ref && o.ref.returned); }
    // 仲間の盾: 矢は刺さり、構えていれば丸太や石も止まる（自分の盾が傷むかどうかは、その人の画面が決める）
    const rs = h1.kind === 'rshield' ? h1 : h2.kind === 'rshield' ? h2 : null;
    if (rs) { const o = rs === h1 ? h2 : h1; return o.kind === 'arrow' ? !!(o.ref && o.ref.returned) : o.kind === 'heavy' ? rs.ref.guardT < 0.5 : true; }
    // 下ろした盾（構えていない）は、丸太・大岩・石を止められない（脚や体に当たる）
    if ((h1.kind === 'heavy' && h2.kind === 'shield') || (h2.kind === 'heavy' && h1.kind === 'shield')) return player.guardT < 0.5 && player.bashT <= 0;
    return false;
  };
  const _d = new V3(), _lp = new V3(), _tip = new V3();
  function processEvents() {
    const evs = P.events.splice(0);
    for (const ev of evs) {
      const ka = ev.a.kind, kb = ev.b.kind;
      if (ka === 'arrow' || kb === 'arrow') {
        const ar = (ka === 'arrow' ? ev.a : ev.b).ref, other = ka === 'arrow' ? ev.b : ev.a;
        if (!ar || ar.state === 'stuck' || ar.state === 'gone') continue;
        if (!ar.firstHit) { ar.firstHit = other.kind; if (SB.hitTally && ar.who) { const t = (SB.hitTally[ar.who.id] = SB.hitTally[ar.who.id] || {}); t[other.kind] = (t[other.kind] || 0) + 1; } }
        if (other.kind === 'shield') onShieldHit(ar, ev);
        else if (other.kind === 'rshield') onRemoteShield(ar, other.ref, ev);
        else if (other.kind === 'player') onPlayerHit(ar, ev);
        else if (other.kind === 'archer') onArcherHit(ar, other.ref, ev);
        else if (other.kind === 'wood' || other.kind === 'ground') onWorldHit(ar, ev, true);
        else if (other.kind === 'stone') onWorldHit(ar, ev, false);
      } else if (ka === 'heavy' || kb === 'heavy') {
        const hz = (ka === 'heavy' ? ev.a : ev.b).ref, other = ka === 'heavy' ? ev.b : ev.a;
        if (!hz || hz.dead) continue;
        if (other.kind === 'shield') onHeavyShield(hz, ev);
        else if (other.kind === 'player') onHeavyBody(hz, ev);
        else if (hz.kind === 'catRock' && !hz.landed && (other.kind === 'ground' || other.kind === 'stone' || other.kind === 'wood')) catLanded(hz, ev);
        else if (hz.kind === 'rock' && !hz.landed && (other.kind === 'ground' || other.kind === 'stone' || other.kind === 'wood')) {
          hz.landed = true; const dd = distTo(ev.p); if (dd < 30) AU.rockHit(panOf(ev.p), 0.4 * (1 - dd / 30)); fx.dust(ev.p, 5);
        }
      }
    }
  }
  function onShieldHit(ar, ev) {
    if (ar.state !== 'fly' || shield.broken) return;
    ar.touchedShield = true;
    const sp = ar.prevVel.length(); _d.copy(ar.prevVel).divideScalar(sp || 1);
    const cos = -_d.dot(shield.normal);
    const pan = panOf(ev.p);
    const parry = (SB.time <= player.parryUntil && player.guardHeld && !player.dead) || player.bashT > 0.08;
    if (parry) {
      const v = new V3().copy(ar.prevVel);
      const rs = A.reflectSpread();
      putOut(ar);
      if (rs != null && ar.who && ar.who.alive) {
        // 跳ね返し: 撃った射手へ飛んでいく
        const from = new V3(ev.p.x, ev.p.y, ev.p.z).addScaledVector(shield.normal, 0.35);
        G.aimVelocity(from, new V3(ar.who.x, ar.who.y + 1.15, ar.who.z), new V3(), 38, 0, rs, v);
        ar.returned = true;
        tellHit(ar, 'r', from, v);
        P.teleport(ar.h, from, new Q().setFromUnitVectors(ZAX, _d.copy(v).normalize()));
        P.setVelocity(ar.h, v, { x: 0, y: 0, z: 0 });
        ar.prevVel.copy(v); ar.trail.length = 0;
      } else {
        v.addScaledVector(shield.normal, -2 * v.dot(shield.normal)).multiplyScalar(0.8).addScaledVector(shield.normal, 8).add(_t2.set(0, 3, 0));
        P.setVelocity(ar.h, v, { x: G.rnd(40), y: G.rnd(40), z: G.rnd(40) });
        tellHit(ar, 'p');
        ar.state = 'loose'; ar.looseT = 0; ar.trail.length = 0;
      }
      ar.parried = true;
      stats.parried++;
      SB.hitstop = 0.075; shake(0.12);
      fx.sparks(ev.p, shield.normal, 26); fx.ring(ev.p, shield.normal);
      AU.clang(pan, 0.9);
      updateHUD();
      return;
    }
    if (cos > STICK_COS && sp > STICK_SPEED) {
      _tip.copy(ev.p).addScaledVector(_d, 0.08);
      shield.group.updateMatrixWorld();
      stickAt(ar, _tip, _d, shield.group);
      shield.stuck.push({ ar, t: SB.time });
      tellHit(ar, 's');
      if (ar.fire) ar.burnT = 3;
      stats.stuck++; stats.blocked++;
      _lp.copy(ev.p); shield.group.worldToLocal(_lp);
      addCrack(_lp);
      if (ar.bolt) {
        // バリスタの大矢: 盾が大きく傷み、後ろへ強く押される
        shield.damage += BOLT_DMG; addCrack(_lp); addCrack(_lp);
        player.knock.addScaledVector(_t2.set(_d.x, 0, _d.z).normalize(), player.guardT > 0.5 ? 5 : 7);
        fx.sparks(ev.p, shield.normal, 18); AU.rockHit(pan, 1); shake(0.3); SB.hitstop = 0.06;
      }
      drawShieldFace();
      fx.chips(ev.p, shield.normal, 10);
      AU.thunk(pan, 0.85); if (shieldUsed() >= shieldHP() - 3) AU.crack(pan, 0.5);
      shake(0.05);
      if (shieldUsed() >= shieldHP()) breakShield(ev.p);
      updateHUD();
    } else {
      ar.state = 'loose'; ar.looseT = 0; stats.deflected++; stats.blocked++;
      putOut(ar);
      fx.sparks(ev.p, shield.normal, 6);
      AU.glance(pan, 0.6);
      updateHUD();
    }
  }
  function onPlayerHit(ar, ev) {
    if (player.dead || ar.state !== 'fly') return;
    const sp = ar.prevVel.length();
    if (ar.parried || sp < HURT_SPEED) return;
    stats.hitsTaken++;
    tellHit(ar, 'b');
    if (SB.godMode) { removeArrow(ar); return; }
    _d.copy(ar.prevVel).divideScalar(sp);
    if (!hurt(_d, ar.bolt ? 'バリスタの大矢' : ar.fire ? '火矢' : '矢')) { removeArrow(ar); return; }
    _tip.copy(ev.p).addScaledVector(_d, 0.12);
    hero.group.updateMatrixWorld();
    putOut(ar);
    stickAt(ar, _tip, _d, hero.group);
    player.stuckArrows.push(ar);
  }
  function onArcherHit(ar, a, ev) {
    if (!ar.returned || !a || !a.alive) return;
    if (ar.ghost) { removeArrow(ar); return; } // 仲間が跳ね返した矢（倒したかどうかは仲間の画面が決める）
    const sp = ar.prevVel.length(); _d.copy(ar.prevVel).divideScalar(sp || 1);
    _tip.copy(ev.p).addScaledVector(_d, 0.12);
    a.root.updateMatrixWorld();
    stickAt(ar, _tip, _d, a.body); a.hitAr.push(ar);
    if (MP.on) MP.send({ t: 'kill', a: a.id, d: [+_d.x.toFixed(2), +_d.z.toFixed(2)] });
    killArcher(a, _d); stats.archersDown++; updateHUD();
  }
  function onWorldHit(ar, ev, canStick) {
    if (ar.state !== 'fly') return;
    const sp = ar.prevVel.length(); _d.copy(ar.prevVel).divideScalar(sp || 1);
    const n = _t1.set(ev.n.x, ev.n.y, ev.n.z).normalize();
    if (canStick && sp > 10 && Math.abs(_d.dot(n)) > 0.3) {
      _tip.copy(ev.p).addScaledVector(_d, 0.15);
      stickAt(ar, _tip, _d, null);
      worldStuck.push(ar);
      if (ar.fire) ar.burnT = 2.5;
      if (worldStuck.length > 90) removeArrow(worldStuck.shift());
      const dist = distTo(ev.p);
      if (dist < 25) AU.thud(panOf(ev.p), 0.5 * (1 - dist / 25));
      fx.dust(ev.p, 6);
    } else {
      ar.state = 'loose'; ar.looseT = 0; putOut(ar);
      if (!canStick) fx.sparks(ev.p, n, 3);
    }
  }
  function onHeavyShield(hz, ev) {
    if (shield.broken || hz.hitCd > 0) return;
    const sp = hz.prevVel.length();
    if (sp < 2.5) return;
    hz.hitCd = 0.8;
    _d.copy(hz.prevVel).divideScalar(sp);
    const pan = panOf(ev.p);
    // 押される（重さ × 速さ。構えていると踏ん張れる）
    const brace = player.guardT > 0.5 ? 0.65 : 1;
    const push = Math.min(9, (hz.H.mass * sp) / 60) * brace;
    _t1.set(_d.x, 0, _d.z); if (_t1.lengthSq() < 1e-4) _t1.copy(shield.normal).negate().setY(0);
    _t1.normalize();
    stats.heavyBlocked++;
    if (player.bashT > 0.08) {
      // 盾の打ちで押し返す（盾は傷まない）
      P.setVelocity(hz.h, _t2.copy(shield.normal).multiplyScalar(hz.kind === 'rock' ? 12 : 6).add(_t3.set(0, 3, 0)));
      player.knock.addScaledVector(_t1, push * 0.25);
      fx.sparks(ev.p, shield.normal, 14); AU.bash(pan, 1); shake(0.15);
      return;
    }
    player.knock.addScaledVector(_t1, push);
    shield.damage += hz.H.dmg;
    _lp.copy(ev.p); shield.group.updateMatrixWorld(); shield.group.worldToLocal(_lp); addCrack(_lp); addCrack(_lp); drawShieldFace();
    fx.chips(ev.p, shield.normal, 16); fx.stones(ev.p, 6);
    AU.rockHit(pan, 1); AU.crack(pan, 0.6);
    shake(0.18 + push * 0.03);
    if (shieldUsed() >= shieldHP()) breakShield(ev.p);
    updateHUD();
  }
  function onHeavyBody(hz, ev) {
    if (player.dead || player.invT > 0) return;
    const sp = hz.prevVel.length();
    if (sp < 4) { _t1.set(hz.prevVel.x, 0, hz.prevVel.z); if (_t1.lengthSq() > 1e-4) player.knock.addScaledVector(_t1.normalize(), 2); return; }
    if (hz.hitCd > 0) return;
    hz.hitCd = 0.5;
    stats.hitsTaken++;
    if (SB.godMode) return;
    _d.copy(hz.prevVel).divideScalar(sp);
    hurt(_d, hz.H.name);
  }

  function breakShield(at) {
    shield.broken = true; stats.shieldsBroken++;
    if (shield.h) { P.remove(shield.h); shield.h = null; }
    shield.group.visible = false;
    const n = shield.normal.clone(), r = shield.r;
    for (let i = 0; i < 6; i++) {
      const th0 = i * Math.PI / 3, th = Math.PI / 3;
      const geo = new THREE.CylinderGeometry(r, r, SHIELD_HT * 2, 4, 1, false, th0, th);
      const mesh = new THREE.Mesh(geo, shieldMats); mesh.castShadow = true;
      mesh.position.copy(shield.pos); mesh.quaternion.copy(shield.quat); scene.add(mesh);
      const pts = []; const pa = geo.attributes.position;
      for (let k = 0; k < pa.count; k++) pts.push({ x: pa.getX(k), y: pa.getY(k), z: pa.getZ(k) });
      const mid = th0 + th / 2;
      const radial = new V3(Math.sin(mid), 0, Math.cos(mid)).applyQuaternion(shield.quat);
      const vel = radial.multiplyScalar(2.5 + Math.random() * 2).addScaledVector(n, 2 + Math.random() * 2).add(new V3(0, 1.5, 0)).add(player.vel);
      const h = P.convex(shield.pos, shield.quat, pts, { motion: 'dynamic', layer: P.L.DEBRIS, kind: 'debris', mass: 0.4, friction: 0.7, restitution: 0.2, vel, ang: { x: G.rnd(12), y: G.rnd(12), z: G.rnd(12) } });
      debris.push({ h, mesh, life: 7 });
    }
    shield.stuck.forEach((s) => loosen(s.ar, { x: G.rnd(2) + player.vel.x, y: 1 + Math.random() * 2, z: G.rnd(2) + player.vel.z }));
    shield.stuck = [];
    fx.chips(at, n, 30);
    AU.shatter(panOf(at), 1);
    shake(0.35);
    world.checkpoints.forEach((c) => { if (!c.spare) { c.spare = spareTemplate.clone(); c.spare.position.set(-2.0, 1.1, 0.45); c.spare.rotation.set(Math.PI / 2 - 0.25, 0, 0); c.group.add(c.spare); } c.spare.visible = true; });
    updateHUD();
  }

  // 体に当たった: お守りがあれば身代わり、なければ倒れる
  function hurt(dir, cause) {
    if (player.invT > 0) return false;
    if (player.amulets > 0) {
      player.amulets--; player.invT = 0.6; stats.amuletsUsed++;
      const c = new V3().copy(player.pos).setY(player.pos.y + 1.2);
      fx.ring(c, new V3().copy(dir).negate(), 0xffe08a); fx.sparks(c, UP, 20);
      AU.amulet(); shake(0.15);
      updateHUD();
      return false;
    }
    kill(dir, cause);
    return true;
  }
  function kill(dir, cause) {
    player.dead = true; player.deadT = 0; player.cause = cause || ''; stats.deaths++;
    player.fallAxis.crossVectors(UP, _t2.set(dir.x, 0, dir.z).normalize()).normalize();
    if (player.fallAxis.lengthSq() < 0.5) player.fallAxis.set(1, 0, 0);
    releaseGuard();
    if (!shield.broken) { hero.group.updateMatrixWorld(); shield.group.updateMatrixWorld(); shield.localM = new THREE.Matrix4().copy(hero.group.matrixWorld).invert().multiply(shield.group.matrixWorld); }
    AU.hurt(0, 0.9); shake(0.3);
    document.getElementById('dead').classList.add('show');
    updateHUD();
  }
  function respawn() {
    // 友達と遊んでいるときは、飛んでいる矢や岩は仲間のものでもあるので消さない
    if (!MP.on) arrows.forEach((ar) => { if (ar.state === 'fly' || ar.state === 'loose') removeArrow(ar); });
    player.stuckArrows.forEach(removeArrow); player.stuckArrows = [];
    debris.forEach((d) => { P.remove(d.h); scene.remove(d.mesh); }); debris.length = 0;
    if (!MP.on) { hazards.forEach(removeHazard); hazards.length = 0; }
    const cp = player.respawnCP;
    // 最後にもらった能力を失い、このチェックポイントで選び直せるようにする
    let lost = null;
    if (cp) {
      lost = A.loseLastAt(cp.id);
      if (lost) cp.claimed = false;
    }
    player.dead = false; player.deadT = 0; player.invT = MP.on ? 2 : 0.8;
    player.pos.set(cp ? cp.x : world.start.x, 0, cp ? cp.z : world.start.z); player.pos.y = world.groundY(player.pos.x, player.pos.z);
    player.vel.set(0, 0, 0); player.knock.set(0, 0, 0); player.dodgeT = 0; player.bashT = 0; player.dodgeCd = 0; player.bashCd = 0;
    player.guardHeld = false; player.guardT = 0; player.insideCP = null;
    view.yaw = world.start.yaw; player.yaw = view.yaw;
    hero.group.quaternion.identity();
    P.teleport(player.h, { x: player.pos.x, y: player.pos.y + 0.85, z: player.pos.z });
    if (SB.focusT > 0) { SB.focusT = 0; document.body.classList.remove('focus'); }
    onAbilityChanged();
    newShield();
    if (!MP.on) archers.forEach((a) => {
      a.state = 'idle'; a.timer = 1.4 + Math.random() * 0.8; a.drawT = 0; a.pull = 0; a.burstLeft = 0;
      if (a.pursuer && a.spawned && a.alive) {
        // 追っ手は町の入り口まで戻る
        if (player.pos.z > a.pursuer.trigger) { a.spawned = false; a.root.visible = false; a.x = a.home.x; a.z = a.home.z; }
        else { a.x = player.pos.x + a.pursuer.side * 3; a.z = player.pos.z + 26; }
        a.y = world.groundY(a.x, a.z); a.root.position.set(a.x, a.y, a.z);
      }
    });
    if (!MP.on) world.launchers.forEach((l) => { l.timer = 2.5; });
    document.getElementById('dead').classList.remove('show');
    updateHUD();
  }
  function killArcher(a, dir) {
    if (!a.alive) return;
    a.alive = false; a.deadT = 0; a.state = 'idle'; a.pull = 0;
    if (a.marker) { dropMarker(a.marker); a.marker = null; }
    if (a.aimLine) a.aimLine.visible = false;
    a.fallAxis.crossVectors(UP, _t2.set(dir.x, 0, dir.z).normalize()).normalize();
    if (a.fallAxis.lengthSq() < 0.5) a.fallAxis.set(1, 0, 0);
    if (a.h) { P.remove(a.h); a.h = null; }
    a.glint.scale.setScalar(0.001); a.nock.visible = false; a.rock.visible = false;
    AU.archerDown(panOf(a.root.position), 0.9);
  }

  // ================= 操作 =================
  const keys = {};
  let started = false, paused = true, panelOpen = false, choosing = false, cleared = false;
  function pressGuard() {
    if (player.dead || player.guardHeld) return;
    player.guardHeld = true;
    if (SB.time - player.guardStart >= CFG.parryRepress) player.parryUntil = SB.time + parryWindow();
    player.guardStart = SB.time;
  }
  function releaseGuard() { player.guardHeld = false; }
  function tryDodge() {
    const d = A.dodge();
    if (!d || player.dodgeCd > 0 || player.dead) return false;
    G.fwd(view.yaw, _f); G.rightOf(view.yaw, _r);
    const dir = new V3();
    if (keys.KeyW || keys.ArrowUp) dir.add(_f);
    if (keys.KeyS || keys.ArrowDown) dir.sub(_f);
    if (keys.KeyD || keys.ArrowRight) dir.add(_r);
    if (keys.KeyA || keys.ArrowLeft) dir.sub(_r);
    if (dir.lengthSq() < 0.01) dir.copy(_f).negate();
    dir.normalize();
    player.dodgeT = 0.2; player.dodgeV.copy(dir).multiplyScalar(d.dist / 0.2); player.dodgeCd = d.cd;
    AU.dodge(); fx.dust(new V3().copy(player.pos).setY(player.pos.y + 0.1), 8);
    return true;
  }
  function tryBash() {
    const b = A.bash();
    if (!b || player.bashCd > 0 || player.dead || shield.broken) return false;
    player.bashT = 0.28; player.bashCd = b.cd;
    computeShieldPose();
    dropStuck(b.drop, 3);
    // 前にある重い物を押し返す
    hazards.forEach((hz) => {
      if (!hz.h) return;
      P.read(hz.h, _t1);
      _t2.copy(_t1).sub(shield.pos);
      if (_t2.length() < 2.6 && _t2.dot(shield.normal) > -0.3) {
        P.setVelocity(hz.h, _t3.copy(shield.normal).multiplyScalar(hz.kind === 'rock' ? 12 : hz.kind === 'log' ? 6 : 3).add(_lp.set(0, 3, 0)));
        hz.hitCd = 0.6;
      }
    });
    AU.bash(0, 0.9); fx.ring(shield.pos, shield.normal, 0xffffff); shake(0.08);
    return true;
  }
  function tryFocus() {
    const f = A.focus();
    if (!f || player.focusCd > 0 || player.dead || SB.focusT > 0) return false;
    SB.focusT = f.dur; player.focusCd = f.cd;
    document.body.classList.add('focus'); AU.focus(true);
    return true;
  }

  const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') && e.target.type !== 'range' && e.target.type !== 'checkbox';
  addEventListener('keydown', (e) => {
    if (A.isOpen() || typing(e) || !started || MP.waiting) return;
    if (e.code === 'Tab') { e.preventDefault(); if (!cleared) togglePanel(); return; }
    if ((MP.on || MP.editing) && !document.pointerLockElement) return;
    if (player.ghost) { if (e.code === 'Space') e.preventDefault(); keys[e.code] = true; if (!e.repeat) MP.key(e.code); return; }
    if (MP.lobby && e.code === 'KeyE' && !e.repeat) { MP.use(); return; }
    if (e.code === 'Space') { e.preventDefault(); if (document.pointerLockElement) tryDodge(); }
    if (e.code === 'KeyQ' && document.pointerLockElement) tryFocus();
    keys[e.code] = true;
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; releaseGuard(); });
  G.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => { if (document.pointerLockElement) e.preventDefault(); });
  addEventListener('mousedown', (e) => {
    if (!document.pointerLockElement) return;
    if (player.ghost) { MP.mouse(e.button, true); return; }
    if (e.button === 2) pressGuard();
    if (e.button === 0) tryBash();
  });
  addEventListener('mouseup', (e) => { if (player.ghost) MP.mouse(e.button, false); if (e.button === 2) releaseGuard(); });
  addEventListener('wheel', (e) => { if (player.ghost && document.pointerLockElement) MP.wheel(Math.sign(e.deltaY)); }, { passive: true });
  addEventListener('mousemove', (e) => {
    if (!document.pointerLockElement) return;
    const k = 0.0022 * CFG.sens;
    view.yaw -= e.movementX * k;
    view.pitch = Math.max(player.ghost ? -1.5 : -0.85, Math.min(1.3, view.pitch - e.movementY * k));
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) { paused = false; showOverlay(null); }
    else { releaseGuard(); if (MP.on) for (const k in keys) keys[k] = false; if (player.ghost) MP.mouse(0, false); if (MP.waiting) return; if (MP.lobby) { if (!panelOpen) MP.menu(); return; } if (MP.editing) { if (!panelOpen) MP.editMenu(); return; } if (started && !SB.testMode && !choosing && !cleared) { paused = true; if (!panelOpen) showOverlay('pause'); } }
  });
  function lockPointer() { try { const r = G.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  document.getElementById('start-btn').addEventListener('click', () => {
    if (!P.ready) return;
    AU.init(); AU.on = CFG.sound; started = true; showOverlay(null); lockPointer();
  });
  document.getElementById('pause').addEventListener('click', () => { AU.init(); lockPointer(); });
  function showOverlay(id) { ['title', 'pause', 'room', 'look', 'wait', 'stages', 'sedit'].forEach((k) => document.getElementById(k).classList.toggle('show', k === id)); }

  // ================= 1 コマの更新 =================
  const _want = new V3();
  function updatePlayer(dt) {
    player.dodgeCd = Math.max(0, player.dodgeCd - dt); player.bashCd = Math.max(0, player.bashCd - dt); player.focusCd = Math.max(0, player.focusCd - dt);
    player.invT = Math.max(0, player.invT - dt);
    if (player.dead) {
      player.deadT += dt;
      const k = Math.min(1, player.deadT / 0.45), e = 1 - Math.pow(1 - k, 3);
      hero.group.quaternion.setFromAxisAngle(player.fallAxis, e * Math.PI * 0.48).multiply(_q2.setFromAxisAngle(UP, player.yaw));
      if (player.deadT > (MP.on ? MP.respawnSec : 1.3)) respawn();
      return;
    }
    if (player.bashT > 0) player.bashT = Math.max(0, player.bashT - dt);
    const gTarget = player.guardHeld ? 1 : 0;
    if (gTarget > player.guardT) player.guardT = Math.min(1, player.guardT + dt / 0.07);
    else if (gTarget < player.guardT) player.guardT = Math.max(0, player.guardT - dt / 0.15);
    G.fwd(view.yaw, _f); G.rightOf(view.yaw, _r);
    _want.set(0, 0, 0);
    if (keys.KeyW || keys.ArrowUp) _want.add(_f);
    if (keys.KeyS || keys.ArrowDown) _want.sub(_f);
    if (keys.KeyD || keys.ArrowRight) _want.add(_r);
    if (keys.KeyA || keys.ArrowLeft) _want.sub(_r);
    const guarding = player.guardHeld || player.guardT > 0.3;
    const gs = A.guardSpeed(), rm = A.runMul();
    const speed = guarding ? gs : (keys.ShiftLeft || keys.ShiftRight ? 6.6 * rm : 4.3);
    if (_want.lengthSq() > 0) _want.normalize().multiplyScalar(speed);
    player.vel.lerp(_want, Math.min(1, dt * 12));
    if (player.dodgeT > 0) { player.dodgeT -= dt; player.pos.addScaledVector(player.dodgeV, dt); }
    else player.pos.addScaledVector(player.vel, dt);
    player.pos.addScaledVector(player.knock, dt);
    player.knock.multiplyScalar(Math.exp(-dt * 4));
    collide(player.pos, 0.3);
    player.pos.y = world.groundY(player.pos.x, player.pos.z);
    let ty = null;
    if (guarding || player.bashT > 0) ty = view.yaw;
    else if (player.vel.lengthSq() > 0.5) ty = Math.atan2(-player.vel.x, -player.vel.z);
    if (ty != null) player.yaw += G.angleDiff(ty, player.yaw) * Math.min(1, dt * (guarding ? 20 : 12));
    const hs = Math.hypot(player.vel.x, player.vel.z);
    player.walk += dt * hs * 2.3;
    const sw = Math.sin(player.walk) * Math.min(1, hs / 4) * 0.65;
    hero.parts.legL.rotation.x = sw; hero.parts.legR.rotation.x = -sw;
    hero.parts.armR.rotation.x = sw * 0.8;
    if (hero.ch) { hero.ch.move(player.dead ? 0 : hs); hero.ch.update(dt); }
    LK.flap(hero, hs, dt);
    hero.group.quaternion.setFromAxisAngle(UP, player.yaw);
    // 自己修復
    const me = A.mendEvery();
    if (me && !shield.broken && (shield.stuck.length || shield.damage)) {
      player.mendT += dt;
      if (player.mendT >= me) {
        player.mendT = 0;
        if (shield.stuck.length) dropStuck(1, 1); else { shield.damage = Math.max(0, shield.damage - 1); shield.cracks.shift(); drawShieldFace(); updateHUD(); }
        fx.sparks(new V3().copy(shield.pos), shield.normal, 6);
      }
    } else player.mendT = 0;
  }
  // 壁・柱・木にぶつかったら押し戻す
  function collide(p, rad) {
    const lb = MP.lobby && world.lobby, c = lb ? [lb.x0, lb.x1] : world.corridor(p.z);
    p.x = Math.max(c[0], Math.min(c[1], p.x));
    p.z = Math.max(lb ? lb.z0 : world.zMin, Math.min(lb ? lb.z1 : world.zMax, p.z));
    for (const s of world.solids) {
      const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), r = s.r + rad;
      if (d < r && d > 1e-4) { p.x = s.x + dx / d * r; p.z = s.z + dz / d * r; }
    }
    const gy = world.groundY(p.x, p.z);
    for (const b of world.boxes) {
      if (b.y1 < gy + 0.3 || b.y0 > gy + 1.7) continue;
      const x0 = b.x0 - rad, x1 = b.x1 + rad, z0 = b.z0 - rad, z1 = b.z1 + rad;
      if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) {
        const dl = p.x - x0, dr = x1 - p.x, dn = p.z - z0, df = z1 - p.z, m = Math.min(dl, dr, dn, df);
        if (m === dl) p.x = x0; else if (m === dr) p.x = x1; else if (m === dn) p.z = z0; else p.z = z1;
      }
    }
  }

  const _from = new V3(), _tgt = new V3(), _vel = new V3(), _ah = new V3();
  // ねらわれる人の一覧（ひとり用なら自分だけ。友達と遊ぶときは、攻略している全員）
  let tgts = [player];
  const remotes = [];
  function refreshTargets() { tgts = player.ghost ? [] : [player]; for (const r of remotes) if (r.seen) tgts.push(r); }
  const drawMulOf = (p) => (p === player ? A.drawMul() : p.drawMul || 1);
  const dist3 = (a, p) => Math.hypot(p.pos.x - a.x, p.pos.z - a.z, p.pos.y - a.y);
  const inReach = (a, meta, p) => !p.dead && !(!a.pursuer && p.pos.z < a.z - 5) && dist3(a, p) <= (meta.range || (meta.weapon === 'rock' ? 32 : 58));
  // いちばん近い人（alive なら倒れていない人の中で）
  function nearest(a, alive) {
    let b = null, bd = 1e9;
    for (const p of tgts) { if (alive && p.dead) continue; const d = dist3(a, p); if (d < bd) { bd = d; b = p; } }
    return b;
  }
  const byDist = (a) => (p, q) => dist3(a, p) - dist3(a, q);
  function facePoint(a, x, z) { a.root.rotation.y = Math.atan2(-(x - a.x), -(z - a.z)); }
  function calmDown(a) { a.state = 'idle'; a.drawT = 0; a.pull = 0; a.burstLeft = 0; a.timer = Math.max(a.timer, 0.6); }
  // 射手の状態の変わり目を、友達の画面へ知らせる（自分が敵の受け持ちのとき）
  const tellDraw = (a) => { if (MP.on && MP.sim) MP.tellDraw(a); };
  function updateArchers(dt) {
    const follow = MP.on && !MP.sim; // 敵の受け持ちはほかの人: 知らせのとおりに動かすだけ
    for (const a of archers) {
      if (a.off) continue;
      applyArcherType(a);
      if (a.person.ch && (a.alive || a.deadT < 0.6) && a.root.visible) { a.person.ch.move(a._spd || 0); a.person.ch.update(dt); }
      if (!a.alive) {
        if (a.deadT < 0.6) {
          a.deadT += dt;
          const k = Math.min(1, a.deadT / 0.5), e = 1 - Math.pow(1 - k, 3);
          _t1.copy(a.fallAxis).applyAxisAngle(UP, -a.root.rotation.y);
          a.body.quaternion.setFromAxisAngle(_t1, e * Math.PI * 0.5);
        }
        continue;
      }
      if (follow) { followArcher(a, dt); continue; }
      if (a.ctl) { MP.drive(a, dt); poseArcher(a); continue; } // 憑依している敵
      // 追っ手: 町に入ると現れて、後ろからついてくる
      if (a.pursuer) {
        if (!a.spawned) {
          const lead = tgts.find((p) => !p.dead && p.pos.z < a.pursuer.trigger);
          if (lead && started) {
            a.spawned = true; a.root.visible = true; a.timer = 2.5;
            a.x = lead.pos.x + a.pursuer.side * 3; a.z = Math.min(world.zMax, lead.pos.z + 26);
          } else continue;
        }
        const f = nearest(a, true) || nearest(a);
        a._spd = 0;
        if (f) {
          const tx = f.pos.x + a.pursuer.side * 3.5, tz = f.pos.z + 17;
          const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
          if (d > 1.5 && !f.dead) { const s = Math.min(d, 3.6 * dt); a.x += dx / d * s; a.z += dz / d * s; a._spd = s / Math.max(dt, 1e-4); }
        }
        _t3.set(a.x, 0, a.z); collide(_t3, 0.3); a.x = _t3.x; a.z = _t3.z;
        a.y = world.groundY(a.x, a.z);
        a.root.position.set(a.x, a.y, a.z);
      }
      const T = typeOf(a), meta = ARCHER_TYPES[a.typeKey];
      const quiet = SB.calm || (SB.only && !SB.only.has(a.id)) || !started || cleared;
      const cand = quiet ? [] : tgts.filter((p) => inReach(a, meta, p));
      if (cand.length > 1) cand.sort(byDist(a));
      // 弓を引いている間は、ねらう人を変えない
      const busy = a.state === 'draw' || a.state === 'burst';
      if (!(busy && cand.includes(a.tgt))) { if (busy) { calmDown(a); tellDraw(a); } a.tgt = cand[0] || null; }
      const look = a.tgt || nearest(a);
      if (look) facePoint(a, look.pos.x, look.pos.z);
      if (!a.tgt) { calmDown(a); poseArcher(a); continue; }
      const drawTime = T.draw * drawMulOf(a.tgt);
      if (a.state === 'idle') {
        a.timer -= dt;
        if (a.timer <= 0) {
          const see = cand.find((p) => meta.noSight || canSee(a, p));
          if (see) { a.tgt = see; a.state = 'draw'; a.drawT = 0; a.need = drawTime; tellDraw(a); } else a.timer = 0.4;
        }
      } else if (a.state === 'draw') {
        a.drawT += dt; a.pull = Math.min(1, a.drawT / drawTime);
        if (a.drawT >= drawTime) {
          shoot(a, T, meta);
          if (meta.burst) { a.burstLeft = meta.burst - 1; a.state = 'burst'; a.timer = meta.burstGap; a.pull = 0.6; }
          else { a.state = 'idle'; a.drawT = 0; a.pull = 0; a.timer = T.interval * (0.7 + Math.random() * 0.6); }
        }
      } else if (a.state === 'burst') {
        a.timer -= dt;
        if (a.timer <= 0) {
          shoot(a, T, meta); a.burstLeft--;
          if (a.burstLeft > 0) a.timer = meta.burstGap;
          else { a.state = 'idle'; a.drawT = 0; a.pull = 0; a.timer = T.interval * (0.7 + Math.random() * 0.6); }
        }
      }
      poseArcher(a);
    }
  }
  // 敵の受け持ちがほかの人のとき: 位置・向き・弓を引く動きを、届いた知らせに合わせる
  function followArcher(a, dt) {
    if (a.pursuer && !a.spawned) return;
    a._spd = 0;
    if (a.np) {
      const k = Math.min(1, dt * 12), ox = a.x, oz = a.z;
      a.x += (a.np.x - a.x) * k; a.y += (a.np.y - a.y) * k; a.z += (a.np.z - a.z) * k;
      a._spd = Math.hypot(a.x - ox, a.z - oz) / Math.max(dt, 1e-4); if (a._spd < 0.3) a._spd = 0;
      a.root.position.set(a.x, a.y, a.z);
    }
    if (a.manual && a.np) a.root.rotation.y += G.angleDiff(a.np.ry, a.root.rotation.y) * Math.min(1, dt * 15);
    else { const look = (a.state === 'draw' && a.tgt) || nearest(a); if (look) facePoint(a, look.pos.x, look.pos.z); }
    if (a.state === 'draw') {
      a.drawT += dt; a.pull = Math.min(1, a.drawT / (a.need || 1));
      if (!a.manual && a.drawT > (a.need || 1) + 2) { a.state = 'idle'; a.pull = 0; } // 知らせが来なかったとき
    }
    poseArcher(a);
  }
  // 自動で撃つ: ねらいを決めて放つ
  function shoot(a, T, meta) {
    const yaw = a.root.rotation.y, tp = a.tgt;
    _tgt.copy(tp.pos); _tgt.y += 1.15;
    if (meta.weapon === 'roll') { rollTrap(a, meta); return; }
    if (meta.weapon === 'lob') {
      // カタパルト: 決まった時間（T 秒）で、主人公の行く先に落ちるように高く投げる
      catapultTarget(a, T.speed, _tgt);
      lob(a, _tgt, T.speed);
      return;
    }
    if (meta.weapon === 'bolt') {
      // バリスタ: 太い大矢をまっすぐ撃つ
      _from.set(a.x, a.y + 1.45, a.z);
      G.aimVelocity(_from, _tgt, tp.vel, T.speed, CFG.lead, 0, _vel);
      _from.addScaledVector(_ah.copy(_vel).normalize(), 2.0);
      G.aimVelocity(_from, _tgt, tp.vel, T.speed, CFG.lead, CFG.spread * 0.6, _vel);
      launch(a, 'bolt', _from, _vel);
      return;
    }
    if (meta.weapon === 'rock') {
      _from.set(a.x, a.y + 2.0, a.z).addScaledVector(G.fwd(yaw, _ah), 0.7);
      G.aimVelocity(_from, _tgt, tp.vel, T.speed, CFG.lead, CFG.spread * 2, _vel);
      launch(a, 'rock', _from, _vel);
      return;
    }
    // 目の高さからねらいを決め、ねらう向き（下向きも含む）の 0.9m 先から放つ。崖や城壁のふちに刺さらないように
    _from.set(a.x, a.y + 1.36, a.z);
    G.aimVelocity(_from, _tgt, tp.vel, T.speed, CFG.lead, 0, _vel);
    _from.addScaledVector(_ah.copy(_vel).normalize(), 0.9);
    G.aimVelocity(_from, _tgt, tp.vel, T.speed, CFG.lead, CFG.spread * (meta.spreadMul || 1), _vel);
    launch(a, 'arrow', _from, _vel);
  }
  function lob(a, to, Tf) {
    _from.set(a.x, a.y + 3.2, a.z).addScaledVector(G.fwd(a.root.rotation.y, _ah), 0.6);
    _vel.copy(to).sub(_from).divideScalar(Tf); _vel.y += 0.5 * 9.81 * Tf;
    launch(a, 'cat', _from, _vel, { T: Tf, to: [+to.x.toFixed(2), +to.z.toFixed(2)] });
  }
  function rollTrap(a, meta) {
    const r = HEAVY[meta.roll].r;
    _from.set(a.x, a.y + r + 0.3, a.z + 1.6);
    launch(a, meta.roll, _from, _vel.set(0, 0, 2.5), { maxZ: Math.min(-196, a.z + 95) });
  }
  // 放つ（自分の画面に出し、友達の画面にも知らせる）
  function launch(a, k, from, vel, o) {
    o = o || {};
    if (MP.on) { o.ni = MP.nextShot(); MP.tellShot(a, k, from, vel, o); }
    return showShot(a, k, from, vel, o);
  }
  function showShot(a, k, from, vel, o) {
    const meta = a ? ARCHER_TYPES[a.typeKey] : null, pan = panOf(from), dist = distTo(from);
    if (a) a.firedAt = SB.time;
    if (k === 'arrow') { AU.twang(pan, Math.max(0.12, 0.7 - dist / 70), meta.pitch); return spawnArrow(from, vel, a, { fire: meta.fire, ni: o.ni }); }
    if (k === 'bolt') { AU.twang(pan, Math.max(0.3, 1 - dist / 90), meta.pitch); AU.thud(pan, 0.6); return spawnArrow(from, vel, a, { bolt: true, ni: o.ni }); }
    const v = { x: vel.x, y: vel.y, z: vel.z };
    if (k === 'rock' || k === 'cat') { stats.fired++; SB.firedLog.push({ who: a.id, speed: typeOf(a).speed, t: SB.time }); }
    if (k === 'rock') { AU.throwRock(pan, Math.max(0.15, 0.8 - dist / 40)); return spawnHeavy('rock', from.clone(), v, a); }
    if (k === 'cat') {
      const hz = spawnHeavy('catRock', from.clone(), v, a);
      if (!a.marker && o.to) a.marker = makeMarker();
      if (a.marker && o.to) a.marker.position.set(o.to[0], world.groundY(o.to[0], o.to[1]) + 0.06, o.to[1]);
      hz.marker = a.marker; a.marker = null; if (hz.marker) { hz.marker.userData.locked = true; hz.marker.userData.t0 = SB.time; hz.marker.userData.T = o.T; }
      hz.life = o.T + 5;
      AU.throwRock(pan, Math.max(0.3, 1 - dist / 90)); AU.rumble(pan, 0.5);
      return hz;
    }
    // 丸太・大岩
    const hz = spawnHeavy(k, from.clone(), v, a); hz.maxZ = o.maxZ;
    if (dist < 110) { AU.rumble(0, 0.7); }
    return hz;
  }
  // 射手から主人公が見えるか（崖・城壁・建物でふさがっていたら弓を引かない）
  const _ray2 = new THREE.Raycaster(), _eye = new V3(), _to = new V3();
  function canSee(a, p) {
    _eye.set(a.x, a.y + 1.36, a.z); _to.copy(p.pos); _to.y += 1.2;
    _to.sub(_eye); const L = _to.length(); _to.divideScalar(L);
    _eye.addScaledVector(_to, 0.9);
    _ray2.set(_eye, _to); _ray2.far = L - 1.4;
    return _ray2.intersectObjects(world.camBlockers, false).length === 0;
  }
  // カタパルトの落ちる場所: 主人公の今の動きを先読みする（道の中に収める）
  function catapultTarget(a, Tf, out) {
    if (a.aimP) return out.copy(a.aimP).setY(world.groundY(a.aimP.x, a.aimP.z) + HEAVY.catRock.r); // 憑依中は、ねらった場所
    const p = a.tgt || player;
    out.copy(p.pos).addScaledVector(_t3.set(p.vel.x, 0, p.vel.z), Tf * CFG.lead * 0.8);
    const c = world.corridor(out.z); out.x = Math.max(c[0], Math.min(c[1], out.x));
    out.y = world.groundY(out.x, out.z) + HEAVY.catRock.r;
    return out;
  }
  const markerGeo = new THREE.RingGeometry(1.1, 1.5, 32); markerGeo.rotateX(-Math.PI / 2);
  function makeMarker() {
    const m = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.renderOrder = 2; scene.add(m); return m;
  }
  function dropMarker(m) { if (m && m.parent) { m.parent.remove(m); m.material.dispose(); } }
  const aimLineMat = new THREE.LineBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.8, depthWrite: false });
  function poseSiege(a, meta) {
    const p = a.pull, mc = a.machine;
    const ft = SB.time - (a.firedAt == null ? -99 : a.firedAt);
    if (meta.weapon === 'roll') mc.load.visible = ft > 1.5;
    else if (meta.weapon === 'bolt') {
      // ねらいの赤い線（引いている間だけ。最後の 0.3 秒は点滅）
      if (!a.aimLine) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3)); a.aimLine = new THREE.Line(g, aimLineMat.clone()); a.aimLine.frustumCulled = false; scene.add(a.aimLine); }
      const on = a.state === 'draw' && p > 0;
      a.aimLine.visible = on;
      if (on) {
        _eye.set(a.x, a.y + 1.45, a.z); if (a.aimP) _to.copy(a.aimP); else { _to.copy((a.tgt || player).pos); _to.y += 1.15; }
        const pa = a.aimLine.geometry.attributes.position; pa.setXYZ(0, _eye.x, _eye.y, _eye.z); pa.setXYZ(1, _to.x, _to.y, _to.z); pa.needsUpdate = true;
        a.aimLine.material.opacity = p < 0.8 ? 0.25 + 0.5 * p : (Math.sin(SB.time * 50) > 0 ? 1 : 0.2);
      }
      if (mc.bolt) mc.bolt.visible = ft > 1.0;
    } else {
      // カタパルト: 腕を引いて、投げると前へ振る。引いている間は落ちる場所に赤い輪
      if (mc.arm) {
        let ang;
        if (mc.asset) {
          // 素材の腕: 0 = 後ろに倒して構えた形。投げると前へ（-2.1）振り、ゆっくり戻る
          if (ft < 0.15) ang = -2.1 * (ft / 0.15);
          else if (ft < 1.6) ang = -2.1 * (1 - (ft - 0.15) / 1.45);
          else ang = 0;
        } else if (ft < 0.15) ang = 2.8 - (2.8 - 1.0) * (ft / 0.15);
        else if (ft < 1.6) ang = 1.0 + (2.5 - 1.0) * ((ft - 0.15) / 1.45);
        else ang = 2.5 + 0.3 * p;
        mc.arm.rotation.x = ang;
        mc.load.visible = ft > 1.6;
      }
      if (a.state === 'draw' && p > 0) {
        if (!a.marker) a.marker = makeMarker();
        catapultTarget(a, CFG.types.catapult.speed, _to);
        a.marker.position.set(_to.x, world.groundY(_to.x, _to.z) + 0.06, _to.z);
        a.marker.scale.setScalar(0.6 + 0.4 * p);
        a.marker.material.opacity = 0.35 + 0.45 * p;
      } else if (a.marker) { dropMarker(a.marker); a.marker = null; }
    }
    a.glint.scale.setScalar(p > 0 ? 0.35 + p : 0.001);
    a.glint.material.opacity = p * (0.6 + 0.4 * Math.sin(SB.time * 40));
  }
  const _aw = new V3();
  function poseArcher(a) {
    const p = a.pull, meta = ARCHER_TYPES[a.typeKey];
    if (meta.siege) { poseSiege(a, meta); return; }
    if (a.person.ch && a.alive) {
      // 腕を弓（または投げる石）へ向ける
      const ch = a.person.ch; a.root.updateMatrixWorld(true);
      if (meta.weapon === 'rock') {
        if (a.state === 'draw') { _aw.set(0.25, 1.5 + 0.9 * p, 0.2 + 0.6 * p); a.person.group.localToWorld(_aw); ch.aim('UpperArmR', 'LowerArmR', _aw); ch.aim('LowerArmR', 'FistR', _aw); }
      } else {
        a.bow.getWorldPosition(_aw); ch.aim('UpperArmL', 'LowerArmL', _aw); ch.aim('LowerArmL', 'FistL', _aw);
        _aw.set(-0.1 - 0.42 * p, 0, 0); a.bow.localToWorld(_aw); ch.aim('UpperArmR', 'LowerArmR', _aw); ch.aim('LowerArmR', 'FistR', _aw);
      }
    }
    if (meta.weapon === 'rock') {
      a.rock.visible = a.state === 'draw';
      a.person.parts.armR.rotation.x = -Math.PI * (0.2 + 0.75 * p);
    } else {
      const pos = a.string.geometry.attributes.position;
      pos.setX(1, -p * 0.42); pos.needsUpdate = true;
      a.nock.visible = p > 0.05; a.nock.rotation.set(0, Math.PI / 2, 0); a.nock.position.set(0.4 - 0.42 * p, 0, 0);
      a.person.parts.armR.rotation.x = Math.PI / 2 * (0.6 + 0.4 * p);
      a.person.parts.armR.position.z = 0.12 * p;
    }
    a.glint.scale.setScalar(p > 0 ? 0.25 + p * 0.75 : 0.001);
    a.glint.material.opacity = p * (0.6 + 0.4 * Math.sin(SB.time * 40));
  }
  function updateLaunchers(dt) {
    if ((MP.on && !MP.sim) || world.launchersOff) return;
    for (const l of world.launchers) {
      const inZone = !SB.calm && started && !cleared && tgts.some((p) => !p.dead && p.pos.z < l.zone[1] && p.pos.z > l.zone[0]);
      if (!inZone) continue;
      l.timer -= dt;
      if (l.timer <= 0) {
        l.count++;
        const kind = l.boulderEvery && l.count % l.boulderEvery === 0 ? 'boulder' : 'log';
        const r = HEAVY[kind].r;
        const x = kind === 'log' ? (Math.random() - 0.5) * 2 : l.x0 + 1 + Math.random() * (l.x1 - l.x0 - 2);
        launch(null, kind, new V3(x, l.y + r + 0.05, l.z), new V3(0, 0, 2.5), { maxZ: l.zone[1] + 4 });
        l.timer = l.interval[0] + Math.random() * (l.interval[1] - l.interval[0]);
      }
    }
  }
  function updateHazards(dt) {
    for (let i = hazards.length - 1; i >= 0; i--) {
      const hz = hazards[i];
      if (hz.dead) { hazards.splice(i, 1); continue; }
      hz.life -= dt; hz.hitCd = Math.max(0, hz.hitCd - dt);
      P.read(hz.h, hz.mesh.position, hz.mesh.quaternion);
      const p = hz.mesh.position;
      if (hz.marker) { const u = hz.marker.userData, k = Math.min(1, (SB.time - u.t0) / u.T); hz.marker.scale.setScalar(1 + 0.12 * Math.sin(SB.time * 25) * k); hz.marker.material.opacity = 0.55 + 0.45 * k; }
      if (hz.life <= 0 || p.y < -5 || (hz.maxZ != null && p.z > hz.maxZ)) { removeHazard(hz); hazards.splice(i, 1); }
    }
  }

  const _pv = new V3(), _wq = new Q();
  function updateArrows(dt) {
    for (let i = arrows.length - 1; i >= 0; i--) {
      const ar = arrows[i];
      if (ar.state === 'gone') { arrows.splice(i, 1); continue; }
      ar.age += dt;
      if (ar.burnT > 0) {
        ar.burnT -= dt;
        if (Math.random() < dt * 30) { ar.mesh.getWorldPosition(_t1); ar.mesh.getWorldQuaternion(_wq); fx.flame(_t1.addScaledVector(_t2.set(0, 0, 0.35).applyQuaternion(_wq), 1), 1); }
        if (ar.burnT <= 0) {
          putOut(ar);
          // 盾に刺さった火矢: 燃えて盾が傷む
          if (!shield.broken && shield.stuck.some((s) => s.ar === ar)) {
            shield.damage++; drawShieldFace(); AU.burn(0, 0.6); 
            if (shieldUsed() >= shieldHP()) breakShield(shield.pos.clone());
            updateHUD();
          }
        }
      }
      if (ar.state === 'stuck') continue;
      if (!ar.h) continue;
      P.read(ar.h, ar.mesh.position, ar.mesh.quaternion);
      if (ar.state === 'fly') {
        P.velocity(ar.h, _pv); const sp = _pv.length();
        if (sp > 2) {
          _pv.divideScalar(sp); ar.mesh.quaternion.setFromUnitVectors(ZAX, _pv);
          P.setRotation(ar.h, ar.mesh.quaternion); P.setVelocity(ar.h, null, { x: 0, y: 0, z: 0 });
        }
        ar.trail.push(ar.mesh.position.clone()); if (ar.trail.length > 7) ar.trail.shift();
        if (ar.fire && Math.random() < dt * 40) fx.flame(ar.mesh.position, 1);
        if (!ar.whooshed && !player.dead && !player.ghost && !ar.returned) {
          const d = Math.hypot(ar.mesh.position.x - player.pos.x, ar.mesh.position.y - player.pos.y - 1.3, ar.mesh.position.z - player.pos.z);
          if (d < 2.6) { ar.whooshed = true; AU.whoosh(panOf(ar.mesh.position), 0.5); }
        }
      } else {
        ar.trail.length = 0;
        ar.looseT += dt;
        if (ar.looseT > 6) { removeArrow(ar); continue; }
      }
      if (ar.mesh.position.y < -5 || ar.age > 14) removeArrow(ar);
    }
  }
  function updateDebris(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]; d.life -= dt;
      P.read(d.h, d.mesh.position, d.mesh.quaternion);
      if (d.life <= 0) { P.remove(d.h); scene.remove(d.mesh); debris.splice(i, 1); }
    }
    for (let i = wobbles.length - 1; i >= 0; i--) {
      const w = wobbles[i]; w.t += dt;
      const a = w.amp * Math.exp(-w.t * 7) * Math.sin(w.t * 48);
      w.obj.quaternion.copy(w.base).multiply(_q2.setFromAxisAngle(_t1.set(1, 0.4, 0).normalize(), a));
      if (w.t > 0.9) { w.obj.quaternion.copy(w.base); wobbles.splice(i, 1); }
    }
  }

  // チェックポイント・区間・城
  let sectionIdx = -1;
  function checkpoints() {
    if (player.dead || cleared) return;
    let inside = null;
    for (const cp of world.checkpoints) {
      if (Math.hypot(player.pos.x - cp.x, player.pos.z - cp.z) < 1.8 && Math.abs(player.pos.y - cp.y) < 2) { inside = cp; break; }
    }
    if (inside && player.insideCP !== inside) {
      // 入った瞬間
      if (player.respawnCP !== inside && !inside.start) { AU.checkpoint(); }
      player.respawnCP = inside;
      player.amulets = A.amulets();
      updateHUD();
    }
    player.insideCP = inside;
    if (!inside) return;
    if (choosing) return;
    if (shield.broken) { newShield(); AU.pickup(); }
    if (inside.offer && !inside.claimed && !choosing) openChoice(inside);
  }
  function openChoice(cp) {
    const ids = A.offer(3);
    cp.claimed = true;
    if (!ids.length) return;
    choosing = true; releaseGuard();
    for (const k in keys) keys[k] = false;
    if (document.pointerLockElement) document.exitPointerLock();
    A.show(ids, (id) => {
      A.gain(id, cp.id); AU.ability();
      onAbilityChanged();
      choosing = false; player.invT = Math.max(player.invT, MP.on ? 1 : 0);
      if (!SB.testMode) lockPointer();
    }, `チェックポイント「${cp.label}」── 能力を 1 つ選ぶ`);
  }
  function onAbilityChanged() {
    applyShieldSize();
    player.amulets = player.insideCP ? A.amulets() : Math.min(player.amulets, A.amulets());
    drawShieldFace(); updateHUD();
  }
  function sections() {
    let idx = -1;
    world.sections.forEach((s, i) => { if (player.pos.z <= s.z) idx = i; });
    if (idx > sectionIdx) { sectionIdx = idx; }
    const h = world.house;
    if (h && !cleared && !player.dead && Math.abs(player.pos.x - h.x) < (h.halfW || 1.4) && player.pos.z < h.doorZ + 1.2) { if (MP.on) MP.goal(); else clearGame(); }
  }
  const fmtT = (t) => `${Math.floor(t / 60)}分${String(Math.floor(t % 60)).padStart(2, '0')}秒`;
  function clearGame() {
    cleared = true; releaseGuard();
    if (document.pointerLockElement) document.exitPointerLock();
    if (SB.focusT > 0) { SB.focusT = 0; document.body.classList.remove('focus'); }
    AU.clear();
    const h = world.house; if (h && h.open) h.open(); else if (h && h.door) h.door.rotation.y = -1.3;
    let best = 0; try { best = parseFloat(localStorage.getItem('shieldback.best') || '0') || 0; } catch (e) {}
    const custom = SB.custom, isBest = !custom && (!best || stats.time < best); // 自分で作ったステージの時間は、最速の記録に入れない
    if (isBest && !SB.godMode) { try { localStorage.setItem('shieldback.best', String(stats.time)); } catch (e) {} }
    const ab = A.defs.filter((d) => A.level(d.id)).map((d) => `${d.name} Lv${A.level(d.id)}`).join('・') || 'なし';
    document.getElementById('clear-stats').innerHTML =
      `<tr><th>かかった時間</th><td>${fmtT(stats.time)}${isBest ? ' <b class="best">最速！</b>' : custom ? '' : `（最速 ${fmtT(best)}）`}</td></tr>` +
      `<tr><th>倒れた回数</th><td>${stats.deaths} 回</td></tr>` +
      `<tr><th>盾で防いだ矢</th><td>${stats.blocked} 本</td></tr>` +
      `<tr><th>受け止めた重い物</th><td>${stats.heavyBlocked} 個</td></tr>` +
      `<tr><th>壊れた盾</th><td>${stats.shieldsBroken} 枚</td></tr>` +
      `<tr><th>倒した射手</th><td>${stats.archersDown} 人</td></tr>` +
      `<tr><th>持っていた能力</th><td>${ab}</td></tr>`;
    if (custom) MP.customClear();
    document.getElementById('clear').classList.add('show');
    const btn = document.getElementById('clear-again'); if (btn) btn.focus();
  }

  function update(dt, pdt) {
    SB.time += dt;
    if (started && !cleared) stats.time += pdt;
    refreshTargets();
    if (MP.on) MP.update(pdt);
    if (MP.lobby) { lobbyTick(pdt); return; }
    const solo = !player.ghost; // 対戦で敵を置く人は、主人公の体を持たない
    if (solo) {
      if (MP.on && choosing) player.invT = 0.5; // 能力を選んでいる間もゲームは進むので、守る
      updatePlayer(pdt);
      hero.group.position.copy(player.pos); hero.group.updateMatrixWorld();
      if (!shield.broken) {
        if (!player.dead) computeShieldPose();
        else if (shield.localM) { _m4.multiplyMatrices(hero.group.matrixWorld, shield.localM); _m4.decompose(shield.pos, shield.quat, _t1); shield.normal.set(0, 1, 0).applyQuaternion(shield.quat); }
      }
    }
    for (const r of remotes) updateRemote(r, pdt);
    updateArchers(MP.on ? pdt : dt); // 友達と遊ぶときは、自分の「集中」で敵の動きまでは遅くしない（飛んでいる矢は自分の画面で遅くなる）
    updateLaunchers(MP.on ? pdt : dt);
    if (solo) P.moveKinematic(player.h, { x: player.pos.x, y: player.pos.y + 0.85, z: player.pos.z }, { x: 0, y: 0, z: 0, w: 1 }, dt);
    for (const a of archers) if (a.h && ((a.pursuer && a.spawned) || a.ctl || a.np)) P.moveKinematic(a.h, { x: a.x, y: a.y + 0.85, z: a.z }, { x: 0, y: 0, z: 0, w: 1 }, dt);
    if (shield.h) {
      P.moveKinematic(shield.h, shield.pos, shield.quat, dt);
      shield.group.position.copy(shield.pos); shield.group.quaternion.copy(shield.quat);
    }
    for (const r of remotes) if (r.sh) P.moveKinematic(r.sh, r.shield.pos, r.shield.quat, dt);
    for (const ar of arrows) if (ar.state === 'fly' && ar.h) P.velocity(ar.h, ar.prevVel);
    for (const hz of hazards) if (hz.h) P.velocity(hz.h, hz.prevVel);
    P.step(dt);
    processEvents();
    updateArrows(dt);
    updateHazards(dt);
    updateDebris(dt);
    if (solo) { checkpoints(); sections(); poseShieldArm(); }
  }
  // 1 コマ: 集中中はまわりだけゆっくり（自分はふつうの速さ）
  function tick(real) {
    const slow = CFG.slow && !MP.on ? 0.3 : 1;
    let ts = 1;
    if (SB.focusT > 0) {
      SB.focusT -= real * slow; ts = 0.35;
      if (SB.focusT <= 0) { SB.focusT = 0; document.body.classList.remove('focus'); AU.focus(false); }
    }
    update(real * slow * ts, real * slow);
  }
  const _sh = new V3(), _la = new V3();
  function poseShieldArm() {
    if (player.dead) return;
    hero.group.updateMatrixWorld();
    if (hero.ch) {
      // 盾を持つ左腕: 上腕と前腕を盾の裏の中心へ向ける（歩く動きの上から重ねる）
      if (shield.broken) return;
      hero.group.updateMatrixWorld(true);
      _sh.copy(shield.pos).addScaledVector(shield.normal, -0.1);
      hero.ch.aim('UpperArmL', 'LowerArmL', _sh); hero.ch.aim('LowerArmL', 'FistL', _sh);
      return;
    }
    if (shield.broken) { hero.parts.armL.quaternion.setFromAxisAngle(_t1.set(1, 0, 0), -Math.sin(player.walk) * 0.5); return; }
    _sh.copy(shield.pos).addScaledVector(shield.normal, -0.08);
    hero.group.worldToLocal(_sh);
    _la.copy(_sh).sub(hero.parts.armL.position).normalize();
    hero.parts.armL.quaternion.setFromUnitVectors(_t1.set(0, -1, 0), _la);
  }

  // ================= カメラ（主人公の真後ろ・少し上。壁にめり込まない） =================
  let shakeAmp = 0;
  function shake(a) { shakeAmp = Math.max(shakeAmp, a); }
  const _cp = new V3(), _ct = new V3(), _co = new V3(), _cd = new V3();
  const ray = new THREE.Raycaster();
  function updateCamera(dt) {
    if (MP.lobby && MP.lookCamera(camera)) { shakeAmp = 0; afterCamera(dt, camera.position); return; }
    if (player.ghost) { MP.camera(dt, camera); shakeAmp = 0; afterCamera(dt, camera.position); return; }
    viewDir(_dir);
    _ct.copy(player.pos); _ct.y += 1.6;
    const back = player.dead ? 6.4 : 5.2;
    _cp.copy(_ct).addScaledVector(_dir, -back); _cp.y += 0.6;
    if (world.camBlockers.length) {
      _co.copy(_ct).setY(_ct.y + 0.6);
      _cd.copy(_cp).sub(_co); const L = _cd.length(); _cd.divideScalar(L);
      ray.set(_co, _cd); ray.far = L;
      const hit = ray.intersectObjects(world.camBlockers, false)[0];
      if (hit) _cp.copy(_co).addScaledVector(_cd, Math.max(0.6, hit.distance - 0.3));
    }
    _cp.y = Math.max(world.groundY(_cp.x, _cp.z) + 0.3, _cp.y);
    if (shakeAmp > 0.001) { _cp.x += G.rnd(shakeAmp); _cp.y += G.rnd(shakeAmp); _cp.z += G.rnd(shakeAmp); shakeAmp *= Math.exp(-dt * 9); }
    camera.position.copy(_cp);
    camera.lookAt(_t1.copy(_cp).add(_dir));
    afterCamera(dt, _cp);
  }
  function afterCamera(dt, cp) {
    G.sky.position.copy(cp);
    if (G.clouds) G.clouds.rotation.y += dt * 0.004; // 雲がゆっくり流れる
    sun.position.set(player.pos.x + 22, player.pos.y + 40, player.pos.z + 14); sun.target.position.copy(player.pos); sun.target.updateMatrixWorld();
  }
  function viewDir(out) { const c = Math.cos(view.pitch); return out.set(-Math.sin(view.yaw) * c, Math.sin(view.pitch), -Math.cos(view.yaw) * c); }
  function panOf(p) {
    const dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, dz) || 1;
    return (dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw)) / d;
  }
  function distTo(p) { return Math.hypot(p.x - player.pos.x, p.y - player.pos.y, p.z - player.pos.z); }

  // ================= 画面の表示（HUD） =================
  const hudPips = document.getElementById('pips'), hudShieldText = document.getElementById('shield-text');
  function updateHUD() {
    const hp = Math.max(1, Math.round(shieldHP())), left = shield.broken ? 0 : Math.max(0, hp - shieldUsed());
    const shown = Math.min(hp, 30);
    if (hudPips.childElementCount !== shown) { hudPips.innerHTML = ''; for (let i = 0; i < shown; i++) hudPips.appendChild(document.createElement('i')); }
    [...hudPips.children].forEach((el, i) => { el.className = i < left ? 'on' : ''; });
    hudShieldText.textContent = (shield.broken ? '盾なし。光る台へ' : `あと ${left} で壊れる`) + (player.amulets > 0 ? `　お守り ${'✦'.repeat(player.amulets)}` : '');
    document.getElementById('hud-shield').classList.toggle('broken', shield.broken);
  }
  let lastAbilRender = 0;
  function updateLiveHUD(now) {
    const h = world.house;
    if (h) document.getElementById('progress').innerHTML = `${h.name || '家'}まで <b>${Math.max(0, Math.round(player.pos.z - h.doorZ))}</b> m<small>${fmtT(stats.time)}</small>`;
    if (now - lastAbilRender > 100) {
      lastAbilRender = now;
      const d = A.dodge(), b = A.bash(), f = A.focus();
      A.renderList({
        dodge: d && { left: player.dodgeCd, total: d.cd },
        bash: b && { left: player.bashCd, total: b.cd },
        focus: f && { left: SB.focusT > 0 ? 0 : player.focusCd, total: f.cd, label: SB.focusT > 0 ? '発動中' : '' },
      });
    }
  }
  // 弓を引いている射手の方向（画面の真ん中を囲む印。射手の種類の色）
  const ind = document.getElementById('indicators'), ictx = ind.getContext('2d');
  function drawIndicators() {
    const Wd = ind.width, H = ind.height;
    ictx.clearRect(0, 0, Wd, H);
    if (!started || player.dead || cleared || player.ghost) return;
    const cx = Wd / 2, cy = H / 2, R = Math.min(Wd, H) * 0.2;
    G.fwd(view.yaw, _f); G.rightOf(view.yaw, _r);
    for (const a of archers) {
      if (!a.alive || (a.state !== 'draw' && a.state !== 'burst')) continue;
      if (MP.on && (a.manual ? dist3(a, player) > 95 : a.tgt !== player)) continue; // 仲間をねらっている射手は出さない
      const dx = a.x - player.pos.x, dz = a.z - player.pos.z;
      const ang = Math.atan2(dx * _r.x + dz * _r.z, dx * _f.x + dz * _f.z);
      const el = Math.atan2(a.y + 1.3 - player.pos.y - 1.2, Math.hypot(dx, dz));
      const p = a.state === 'burst' ? 1 : a.pull, alpha = 0.35 + 0.65 * p, c = ARCHER_TYPES[a.typeKey].ind;
      ictx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`; ictx.lineWidth = 6 + 4 * p; ictx.lineCap = 'round';
      ictx.beginPath(); ictx.arc(cx, cy, R, ang - Math.PI / 2 - 0.22, ang - Math.PI / 2 + 0.22); ictx.stroke();
      const px = cx + Math.sin(ang) * (R + 22), py = cy - Math.cos(ang) * (R + 22);
      ictx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`; ictx.font = 'bold 16px sans-serif'; ictx.textAlign = 'center'; ictx.textBaseline = 'middle';
      if (el > 0.55) ictx.fillText('▲ 上', px, py);
      else if (ARCHER_TYPES[a.typeKey].weapon === 'rock') ictx.fillText('石', px, py);
      else if (ARCHER_TYPES[a.typeKey].weapon === 'bolt') ictx.fillText('大矢', px, py);
      else if (ARCHER_TYPES[a.typeKey].weapon === 'lob') ictx.fillText('大岩', px, py);
    }
  }

  // ================= 調整パネル =================
  const SLIDERS = [
    ['parryWindow', 'はじきの受付時間', 0.05, 0.4, 0.01, '秒'],
    ['parryRepress', '連打ではじけない時間', 0, 1, 0.05, '秒'],
    ['lead', '射手の先読み', 0, 1, 0.05, ''],
    ['spread', 'ねらいのばらつき', 0, 4, 0.1, '度'],
    ['shieldHP', '盾が壊れる本数', 1, 30, 1, '本'],
    ['sens', 'マウス感度', 0.3, 2.5, 0.05, ''],
  ];
  const TYPE_SLIDERS = [
    ['speed', '矢の速さ', 10, 55, 1, 'm/秒'],
    ['interval', '撃つ間隔', 0.4, 6, 0.1, '秒'],
    ['draw', '弓を引く時間（予告）', 0.2, 1.8, 0.05, '秒'],
  ];
  const fmt = (v, st) => (st >= 1 ? String(Math.round(v)) : v.toFixed(st < 0.1 ? 2 : 1));
  function sliderRow(obj, k, label, mn, mx, st, unit, after) {
    const row = document.createElement('label'); row.className = 'row';
    row.innerHTML = `<span>${label}</span><input type="range" min="${mn}" max="${mx}" step="${st}" value="${obj[k]}"><output>${fmt(obj[k], st)}${unit}</output>`;
    const inp = row.querySelector('input'), out = row.querySelector('output');
    inp.addEventListener('input', () => { obj[k] = parseFloat(inp.value); out.textContent = fmt(obj[k], st) + unit; saveCfg(); if (after) after(); });
    return row;
  }
  function buildPanel() {
    const box = document.getElementById('sliders'); box.innerHTML = '';
    // 友達と遊んでいるときは、公平にするためマウス感度と音だけ変えられる
    document.getElementById('panel').classList.toggle('mp', MP.on);
    SLIDERS.filter((s) => !MP.on || s[0] === 'sens').forEach(([k, label, mn, mx, st, unit]) => box.appendChild(sliderRow(CFG, k, label, mn, mx, st, unit, k === 'shieldHP' ? () => { drawShieldFace(); updateHUD(); } : null)));
    const tb = document.getElementById('type-sliders'); tb.innerHTML = '';
    if (!MP.on) Object.keys(ARCHER_TYPES).filter((tk) => !ARCHER_TYPES[tk].trap).forEach((tk) => {
      const t = ARCHER_TYPES[tk], g = document.createElement('div'); g.className = 'type';
      g.innerHTML = `<h4><i style="background:rgb(${t.ind.join(',')})"></i>${t.label}</h4>`;
      TYPE_SLIDERS.map((row) => (tk === 'catapult' && row[0] === 'speed' ? ['speed', '', 1.5, 4, 0.1, '秒'] : row[0] === 'speed' && tk === 'ballista' ? ['speed', '', 20, 80, 1, 'm/秒'] : row[0] === 'interval' ? ['interval', '', 0.4, 9, 0.1, '秒'] : row[0] === 'draw' ? ['draw', '', 0.2, 2.5, 0.05, '秒'] : row).map((v, i) => (i === 1 && !v ? row[1] : v))).forEach(([k, label, mn, mx, st, unit]) => g.appendChild(sliderRow(CFG.types[tk], k, tk === 'catapult' && k === 'speed' ? '岩が飛ぶ時間（秒）' : tk === 'catapult' && k === 'draw' ? '腕を引く時間（予告）' : tk === 'ballista' && k === 'draw' ? 'ねらう時間（赤い線）' : tk === 'thrower' && k === 'speed' ? '石の速さ' : tk === 'thrower' && k === 'draw' ? '振りかぶる時間（予告）' : label, mn, mx, st, unit)));
      tb.appendChild(g);
    });
    const slow = document.getElementById('opt-slow'), snd = document.getElementById('opt-sound');
    slow.checked = CFG.slow; snd.checked = CFG.sound;
    slow.onchange = () => { CFG.slow = slow.checked; saveCfg(); };
    snd.onchange = () => { CFG.sound = snd.checked; AU.on = CFG.sound; saveCfg(); };
  }
  function togglePanel(force) {
    panelOpen = force != null ? force : !panelOpen;
    document.getElementById('panel').classList.toggle('show', panelOpen);
    if (panelOpen) { buildPanel(); if (document.pointerLockElement) document.exitPointerLock(); showOverlay(null); paused = true; document.getElementById('panel-close').focus(); }
    else { showOverlay(MP.lobby ? 'room' : MP.editing ? 'sedit' : 'pause'); lockPointer(); }
  }
  document.getElementById('panel-close').addEventListener('click', () => togglePanel(false));
  document.getElementById('panel-reset').addEventListener('click', () => {
    const d = JSON.parse(JSON.stringify(DEF)); if (MP.on) d.slow = CFG.slow; Object.keys(d).forEach((k) => { CFG[k] = d[k]; }); saveCfg(); buildPanel(); AU.on = CFG.sound; drawShieldFace(); updateHUD();
  });

  // ================= ループ =================
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    ind.width = w; ind.height = h;
  }
  addEventListener('resize', resize);
  let last = performance.now(), fpsAcc = 0, fpsN = 0;
  SB.fps = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const real = Math.min(0.1, (now - last) / 1000); last = now;
    fpsAcc += real; fpsN++; if (fpsAcc >= 0.5) { SB.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; document.getElementById('fps').textContent = SB.fps + ' fps'; }
    if (P.ready && started && !cleared && !SB.testMode && (MP.on || (!paused && !choosing))) {
      if (SB.hitstop > 0) SB.hitstop -= real;
      else if (MP.on && real > 1 / 30) { const n = Math.min(3, Math.ceil(real * 30)); for (let i = 0; i < n && !cleared; i++) tick(real / n); } // 遅れたぶんも進める（友達とずれないように）
      else tick(Math.min(real, 1 / 30));
    }
    if (P.ready && SB.booted) {
      updateCamera(real);
      fx.update(real * (CFG.slow ? 0.3 : 1) * (SB.focusT > 0 ? 0.35 : 1), arrows);
      world.checkpoints.forEach((c) => {
        c.ring.material.opacity = 0.55 + 0.35 * Math.sin(now / 300);
        if (c.crystal) { c.crystal.visible = !c.claimed; c.crystal.rotation.y = now / 600; c.crystal.position.y = 1.6 + Math.sin(now / 400) * 0.12; }
        if (c.spare && c.spare.visible) c.spare.rotation.z = Math.sin(now / 500) * 0.15;
      });
      updateLiveHUD(now);
    }
    drawIndicators();
    renderer.render(scene, camera);
  }

  // 友達と遊んでいる間は、画面が隠れていても進める（敵の受け持ちが別のタブを見ても、みんなのゲームが止まらないように）
  let bgWorker = null;
  function background(on) {
    if (!on) { if (bgWorker) { bgWorker.terminate(); bgWorker = null; } return; }
    if (bgWorker) return;
    try {
      bgWorker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50);'], { type: 'text/javascript' })));
      bgWorker.onmessage = () => {
        const now = performance.now();
        if (!document.hidden || now - last < 40 || !started || cleared || !MP.on || SB.testMode) return;
        const real = Math.min(0.2, (now - last) / 1000); last = now;
        const n = Math.ceil(real * 30); for (let i = 0; i < n && !cleared; i++) tick(real / n);
      };
    } catch (e) { bgWorker = null; }
  }

  // ================= 仲間（ほかの人の騎士） =================
  const TEAM = { p0: { hex: 0x2f6fd0, css: '#6fa8ff' }, p1: { hex: 0xc8402f, css: '#ff8a76' }, p2: { hex: 0x3a9a48, css: '#7fdc8c' }, p3: { hex: 0xd9a52a, css: '#ffd766' } };
  function nameTag(text, css) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    x.font = 'bold 34px "Yu Gothic UI", Meiryo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,0.75)'; x.strokeText(text, 128, 32, 246); x.fillStyle = css; x.fillText(text, 128, 32, 246);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    // 壁ごしでも、どこにいるか分かるように手前に描く。遠くても同じ大きさ
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false, toneMapped: false }));
    s.scale.set(0.16, 0.04, 1); s.renderOrder = 10; return s;
  }
  function addRemote(id, name, look) {
    const col = TEAM[id] || TEAM.p1, p = makeHeroPerson(), sh = new THREE.Group();
    const tag = nameTag(name, col.css);
    scene.add(p.group, sh, tag);  p.group.visible = sh.visible = tag.visible = false;
    const r = { id, name, css: col.css, person: p, group: p.group, tag, seen: false, pos: new V3(), vel: new V3(), np: new V3(), yaw: 0, nyaw: 0, vyaw: 0, vpitch: 0, guardT: 0, bashT: 0, dead: false, deadT: 0, fallAxis: new V3(1, 0, 0), broken: false, drawMul: 1, stuckN: 0,
      shield: { group: sh, visual: null, pos: new V3(), quat: new Q(), normal: new V3(0, 0, -1), stuck: [] }, sh: null, r: BASE_R };
    setRemoteLook(r, look || LK.base(id)); remotes.push(r); return r;
  }
  // 仲間の見た目を変える（刺さっている矢はそのまま）
  function setRemoteLook(r, look) {
    const s = r.shield; r.look = look; LK.dress(r.person, look);
    if (s.visual) { s.group.remove(s.visual); s.visual.userData.free(); }
    s.visual = LK.makeShield(look); s.visual.scale.set(r.r / BASE_R, 1, r.r / BASE_R); s.group.add(s.visual);
  }
  function clearStuck(r, keep) { while (r.shield.stuck.length > (keep || 0)) removeArrow(r.shield.stuck.shift()); }
  function removeRemote(id) {
    const i = remotes.findIndex((r) => r.id === id); if (i < 0) return;
    const r = remotes[i]; clearStuck(r); if (r.sh) P.remove(r.sh);
    scene.remove(r.group, r.shield.group, r.tag); r.shield.visual.userData.free(); r.tag.material.map.dispose(); r.tag.material.dispose(); remotes.splice(i, 1);
  }
  // 届いた様子を入れる（s: 位置 x,y,z・速さ vx,vz・体の向き・視線・構え・打ち・倒れた・盾なし・刺さった本数・鷹の目・盾の半径）
  function setRemote(r, s) {
    r.np.set(s[0], s[1], s[2]); r.vel.set(s[3], 0, s[4]); r.nyaw = s[5]; r.nvy = s[6]; r.nvp = s[7]; r.ng = s[8];
    if (s[9] && !(r.bashT > 0) && !r.wasBash) r.bashT = 0.28; r.wasBash = !!s[9];
    const dead = !!s[10];
    if (dead && !r.dead) { r.deadT = 0; r.fallAxis.set(Math.cos(r.nyaw), 0, -Math.sin(r.nyaw)); }
    r.dead = dead; r.broken = !!s[11]; r.stuckN = s[12]; r.drawMul = s[13]; r.nr = s[14];
    if (!r.seen || r.np.distanceTo(r.pos) > 6) { r.pos.copy(r.np); r.yaw = r.nyaw; r.vyaw = r.nvy; } // 初めて見えた・復活で遠くへ移った
    r.seen = true; r.group.visible = r.tag.visible = true;
  }
  const _rd = new V3();
  function updateRemote(r, dt) {
    if (!r.seen) return;
    r.np.addScaledVector(r.vel, dt); // 次の知らせが来るまで、今の速さで進んでいるとみなす
    r.pos.lerp(r.np, Math.min(1, dt * 14)); r.pos.y = r.np.y + (r.pos.y - r.np.y) * 0.8;
    r.yaw += G.angleDiff(r.nyaw, r.yaw) * Math.min(1, dt * 16); r.vyaw += G.angleDiff(r.nvy, r.vyaw) * Math.min(1, dt * 22); r.vpitch += (r.nvp - r.vpitch) * Math.min(1, dt * 22);
    const st = dt / (r.ng > r.guardT ? 0.07 : 0.15); r.guardT += Math.max(-st, Math.min(st, r.ng - r.guardT));
    if (r.bashT > 0) r.bashT = Math.max(0, r.bashT - dt);
    r.group.position.copy(r.pos);
    r.group.quaternion.setFromAxisAngle(UP, r.yaw);
    if (r.dead) { r.deadT += dt; const k = Math.min(1, r.deadT / 0.45), e = 1 - Math.pow(1 - k, 3); r.group.quaternion.premultiply(_q2.setFromAxisAngle(r.fallAxis, e * Math.PI * 0.48)); }
    const ch = r.person.ch; if (ch) { ch.move(r.dead ? 0 : Math.hypot(r.vel.x, r.vel.z)); ch.update(dt); }
    LK.flap(r.person, r.dead ? 0 : Math.hypot(r.vel.x, r.vel.z), dt);
    const on = !r.dead && !r.broken, s = r.shield;
    s.group.visible = on;
    if (on) {
      const c = Math.cos(r.vpitch); poseShield(r, _rd.set(-Math.sin(r.vyaw) * c, Math.sin(r.vpitch), -Math.cos(r.vyaw) * c), s);
      s.group.position.copy(s.pos); s.group.quaternion.copy(s.quat);
      if (Math.abs(r.nr - r.r) > 1e-3 && r.sh) { P.remove(r.sh); r.sh = null; }
      if (!r.sh) { r.r = r.nr; s.visual.scale.set(r.r / BASE_R, 1, r.r / BASE_R); r.sh = P.cylinder(s.pos, s.quat, SHIELD_HT, r.r, { motion: 'kinematic', layer: P.L.ACTOR, kind: 'rshield', ref: r, friction: 0.5, restitution: 0.3 }); }
      if (ch) { r.group.updateMatrixWorld(true); _sh.copy(s.pos).addScaledVector(s.normal, -0.1); ch.aim('UpperArmL', 'LowerArmL', _sh); ch.aim('LowerArmL', 'FistL', _sh); }
      if (s.stuck.length > r.stuckN) { r.over = (r.over || 0) + dt; if (r.over > 0.6) { clearStuck(r, r.stuckN); r.over = 0; } } else r.over = 0; // 本人の画面の本数に合わせる
    } else { if (r.sh) { P.remove(r.sh); r.sh = null; } clearStuck(r); }
    r.tag.position.copy(r.pos); r.tag.position.y += r.dead ? 1.0 : 2.25;
  }
  // 矢が仲間の盾に当たった（見た目だけ）
  function onRemoteShield(ar, r, ev) {
    if (ar.state !== 'fly') return;
    const sp = ar.prevVel.length(); _d.copy(ar.prevVel).divideScalar(sp || 1);
    if (-_d.dot(r.shield.normal) > STICK_COS && sp > STICK_SPEED) stickRemote(ar, r, _tip.copy(ev.p).addScaledVector(_d, 0.08), _d);
    else { ar.state = 'loose'; ar.looseT = 0; putOut(ar); fx.sparks(ev.p, r.shield.normal, 6); }
  }
  function stickRemote(ar, r, tip, dir) {
    r.shield.group.updateMatrixWorld();
    stickAt(ar, tip, dir, r.shield.group); r.shield.stuck.push(ar);
    fx.chips(tip, r.shield.normal, 6); const d = distTo(tip); if (d < 40) AU.thunk(panOf(tip), 0.6 * (1 - d / 40));
  }
  // 自分に当たった矢の結果を、友達へ知らせる（r: 射手へ跳ね返した / p: はじいた / s: 刺さった / b: 体に当たった）
  function tellHit(ar, r, p, v) { if (MP.on && ar.ni) MP.tellHit(ar.ni, r, p, v); }
  // 友達から届いた「この矢はこうなった」
  function remoteHit(r, ni, res, p, v) {
    const ar = arrows.find((a) => a.ni === ni && a.state !== 'gone'), s = r.shield;
    const k = ar ? s.stuck.indexOf(ar) : -1;
    if (res === 's') { if (ar && ar.state === 'fly') { const d = _vel.copy(ar.prevVel).normalize(); if (s.group.visible) stickRemote(ar, r, _from.copy(s.pos).add(_ah.set(G.rnd(0.3), G.rnd(0.3), 0)), d); else removeArrow(ar); } return; }
    if (k >= 0) s.stuck.splice(k, 1);
    if (ar) removeArrow(ar);
    if (res === 'b') return;
    fx.sparks(s.pos, s.normal, 20); fx.ring(s.pos, s.normal); const d = distTo(s.pos); if (d < 60) AU.clang(panOf(s.pos), 0.8 * (1 - d / 60));
    if (res === 'r' && p && v) { const g = spawnArrow(_from.set(p[0], p[1], p[2]), _vel.set(v[0], v[1], v[2]), null, {}); g.returned = g.ghost = g.parried = true; }
  }

  // ================= 対戦の配置・やり直し =================
  function dropArcherFx(a) {
    if (a.marker) { dropMarker(a.marker); a.marker = null; }
    if (a.aimLine) { scene.remove(a.aimLine); a.aimLine.geometry.dispose(); a.aimLine.material.dispose(); a.aimLine = null; }
    a.hitAr.forEach(removeArrow); a.hitAr = [];
  }
  function removeArcher(a) {
    const i = archers.indexOf(a); if (i < 0) return;
    archers.splice(i, 1); dropArcherFx(a); if (a.h) { P.remove(a.h); a.h = null; } scene.remove(a.root);
    if (a.tw) {
      scene.remove(a.tw.g);
      a.tw.hs.forEach((h) => { P.remove(h); statics.splice(statics.indexOf(h), 1); });
      world.solids = world.solids.filter((s) => !a.tw.sols.includes(s)); world.plats = world.plats.filter((p) => p !== a.tw.plat);
    }
  }
  // 射手をはじめの状態へ（on が false なら、ステージから外す）
  function resetArcher(a, on) {
    dropArcherFx(a);
    Object.assign(a, { alive: true, deadT: 0, off: !on, state: 'idle', timer: 1.4 + Math.random() * 0.8, drawT: 0, pull: 0, burstLeft: 0, tgt: null, aimP: null, ctl: false, manual: false, np: null, firedAt: null, spawned: !a.pursuer, x: a.home.x, y: a.home.y, z: a.home.z, _spd: 0 });
    a.body.quaternion.identity(); a.root.position.set(a.x, a.y, a.z); a.root.visible = on && a.spawned;
    if (on && !a.h) a.h = P.capsule({ x: a.x, y: a.y + 0.85, z: a.z }, 0.55, 0.3, { motion: 'kinematic', layer: P.L.ACTOR, kind: 'archer', ref: a });
    else if (on) P.teleport(a.h, { x: a.x, y: a.y + 0.85, z: a.z });
    else if (a.h) { P.remove(a.h); a.h = null; }
  }
  // ================= 障害物（自分で作ったステージ。種類は js/stages.js） =================
  const objs = [];
  function buildObject(k, x, z, r) {
    const d = SB.Stages.OBJ[k], w = (r ? d.size[2] : d.size[0]) / 2, l = (r ? d.size[0] : d.size[2]) / 2, H = d.size[1];
    const y = Math.min(world.groundY(x, z - l), world.groundY(x, z + l)), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = r ? Math.PI / 2 : 0;
    const box = (bw, bh, bd, m, bx, by, bz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m); o.position.set(bx, by, bz); o.castShadow = o.receiveShadow = true; o.userData.own = true; g.add(o); };
    if (d.boards) {
      for (let i = 0; i < 6; i++) box(0.41, 1.75 + (i % 3) * 0.07, 0.1, i % 2 ? M.plank : M.wood, -1.08 + i * 0.432, 0.9, 0);
      for (const py of [0.55, 1.35]) box(2.6, 0.14, 0.1, M.woodDark, 0, py, 0.1);
      for (const px of [-0.95, 0.95]) box(0.14, 1.7, 0.14, M.woodDark, px, 0.85, 0.1);
    } else if (AS) for (const [name, px, py, pz, sw, sh, sd, turn] of d.parts) {
      const i = AS.info(name), s = AS.size(name), q = [(turn ? sd : sw) / s[0], sh / s[1], (turn ? sw : sd) / s[2]], h = new THREE.Group();
      const m = AS.mesh(name, { scale: q, parent: h }); m.position.set(-(i.min[0] + i.max[0]) / 2 * q[0], -i.min[1] * q[1], -(i.min[2] + i.max[2]) / 2 * q[2]);
      h.position.set(px, py, pz); if (turn) h.rotation.y = Math.PI / 2; g.add(h);
    } else box(d.size[0], H, d.size[2], d.kind === 'wood' ? M.wood : M.stone, 0, H / 2, 0);
    scene.add(g);
    const b = { x0: x - w, x1: x + w, z0: z - l, z1: z + l, y0: y, y1: y + H };
    const h = P.box({ x, y: y + H / 2, z }, null, w, H / 2, l, { motion: 'static', kind: d.kind, friction: 0.8 }); statics.push(h); world.boxes.push(b);
    let cb = null; // 背の高い物は、カメラがめり込まないようにする
    if (d.tall) { cb = new THREE.Mesh(new THREE.BoxGeometry(w * 2, H, l * 2), hiddenMat); cb.position.set(x, y + H / 2, z); cb.userData.noPlace = '障害物の上には置けない'; scene.add(cb); cb.updateMatrixWorld(); world.camBlockers.push(cb); }
    const o = { k, x, z, r: r ? 1 : 0, g, h, b, cb }; objs.push(o); return o;
  }
  function removeObject(o) {
    const i = objs.indexOf(o); if (i < 0) return;
    objs.splice(i, 1); scene.remove(o.g); P.remove(o.h); statics.splice(statics.indexOf(o.h), 1); world.boxes.splice(world.boxes.indexOf(o.b), 1);
    o.g.traverse((m) => { if (m.userData.own) m.geometry.dispose(); });
    if (o.cb) { scene.remove(o.cb); o.cb.geometry.dispose(); world.camBlockers.splice(world.camBlockers.indexOf(o.cb), 1); }
  }
  // 最初からやり直す。enemies: ステージの敵を出すか / ghost: 主人公の体を持たない（対戦で敵を置く人）
  function resetRun(o) {
    A.reset(); arrows.forEach(removeArrow); arrows.length = 0; worldStuck.length = 0; wobbles.length = 0;
    shield.stuck = []; player.stuckArrows = [];
    hazards.forEach(removeHazard); hazards.length = 0; debris.forEach((d) => { P.remove(d.h); scene.remove(d.mesh); }); debris.length = 0;
    archers.filter((a) => a.placed).forEach(removeArcher); objs.slice().forEach(removeObject); SB.custom = null;
    archers.forEach((a) => resetArcher(a, o.enemies));
    world.launchersOff = !o.enemies; world.launchers.forEach((l) => { l.timer = 2; l.count = 0; });
    world.checkpoints.forEach((c) => { c.claimed = false; });
    Object.keys(stats).forEach((k) => { stats[k] = 0; });
    if (world.house && world.house.close) world.house.close();
    cleared = false; choosing = false; sectionIdx = -1; SB.focusT = 0; SB.hitstop = 0; document.body.classList.remove('focus');
    for (const k in keys) keys[k] = false;
    document.getElementById('clear').classList.remove('show');
    player.ghost = !!o.ghost;
    player.respawnCP = world.checkpoints.find((c) => c.start) || null; player.amulets = 0; view.pitch = 0.08;
    respawn();
    player.focusCd = 0; hero.group.visible = !player.ghost; hero.group.position.copy(player.pos);
    if (player.ghost) { shield.group.visible = false; if (shield.h) { P.remove(shield.h); shield.h = null; } P.teleport(player.h, { x: 0, y: -400, z: 0 }); }
    document.body.classList.toggle('ghost', player.ghost);
  }
  // 自分の見た目を変える（null なら、ひとり用のいつもの騎士）
  function setLook(look) {
    heroLook = look || LK.base('p0'); LK.dress(hero, heroLook);
    shield.group.remove(shield.visual); shield.visual = LK.shieldMesh(heroLook.shape, shieldMats); shield.visual.scale.set(shield.r / BASE_R, 1, shield.r / BASE_R); shield.group.add(shield.visual);
    spareTemplate = LK.shieldMesh(heroLook.shape, shieldMats); world.checkpoints.forEach((c) => { if (c.spare) { c.group.remove(c.spare); c.spare = null; } });
    drawShieldFace();
  }
  // ================= ロビー（城の中庭。js/world-lobby.js） =================
  let lobbyGroup = null;
  function setLobby(on) {
    MP.lobby = on; document.body.classList.toggle('lobby', on);
    if (on && !lobbyGroup) {
      const n = scene.children.length; world.lobby = SB.Worlds.lobby(W); W.flush();
      const l = scene.children.slice(n); lobbyGroup = new THREE.Group(); lobbyGroup.add(...l); scene.add(lobbyGroup);
    }
    if (lobbyGroup) lobbyGroup.visible = on;
  }
  function putPlayer(x, z, yaw) {
    player.pos.set(x, world.groundY(x, z), z); player.vel.set(0, 0, 0); view.yaw = player.yaw = yaw;
    P.teleport(player.h, { x, y: player.pos.y + 0.85, z }); hero.group.position.copy(player.pos); computeShieldPose();
  }
  // ロビーの 1 コマ: 自分と仲間が歩くだけ（敵・矢・チェックポイントは動かさない）
  function lobbyTick(dt) {
    updatePlayer(dt); hero.group.position.copy(player.pos); hero.group.updateMatrixWorld(); computeShieldPose();
    for (const r of remotes) updateRemote(r, dt);
    P.moveKinematic(player.h, { x: player.pos.x, y: player.pos.y + 0.85, z: player.pos.z }, { x: 0, y: 0, z: 0, w: 1 }, dt);
    if (shield.h) P.moveKinematic(shield.h, shield.pos, shield.quat, dt);
    shield.group.position.copy(shield.pos); shield.group.quaternion.copy(shield.quat);
    for (const r of remotes) if (r.sh) P.moveKinematic(r.sh, r.shield.pos, r.shield.quat, dt);
    P.step(dt); processEvents(); poseShieldArm();
    if (Math.random() < dt * 26) fx.flame(_t1.set(world.lobby.fire.x + G.rnd(0.22), world.lobby.fire.y, world.lobby.fire.z + G.rnd(0.22)), 1);
  }
  // js/mp.js から使う入口
  SB.Game = {
    CFG, HEAVY, world, player, view, keys, stats, archers, remotes, objs, buildObject, removeObject, TEAM, viewDir, typeOf, shoot, launch, lob, rollTrap, showShot, buildArcher, removeArcher, killArcher, remoteHit, addRemote, removeRemote, setRemote, setRemoteLook, setLook, setLobby, putPlayer,
    resetRun, lockCfg, background, showOverlay, lockPointer, fmtT, dist3, catapultTarget, updateHUD,
    shieldInfo: () => ({ broken: shield.broken, n: shield.stuck.length, r: shield.r, bash: player.bashT > 0 }),
    isLive: () => started && !cleared,
    begin() { AU.init(); AU.on = CFG.sound && !SB.muted; started = true; paused = false; cleared = false; panelOpen = false; document.getElementById('panel').classList.remove('show'); showOverlay(null); },
    // 遊びを止めて結果を出す（友達と遊んだとき）
    stop() {
      cleared = true; releaseGuard(); if (A.isOpen()) A.cancel(); choosing = false;
      if (document.pointerLockElement) document.exitPointerLock();
      SB.focusT = 0; document.body.classList.remove('focus'); document.getElementById('dead').classList.remove('show'); document.getElementById('panel').classList.remove('show'); panelOpen = false; showOverlay(null);
    },
    toTitle() { started = false; paused = true; },
    // 止めて、わけを出す（クリックで続く）
    pauseWith(title, text) { paused = true; releaseGuard(); if (document.pointerLockElement) document.exitPointerLock(); document.getElementById('pause-title').textContent = title; document.getElementById('pause-text').textContent = text; showOverlay('pause'); },
    AU,
  };

  // ================= 始める =================
  async function boot() {
    resize();
    const status = document.getElementById('boot-status');
    const ok = await P.init();
    if (!ok) { status.textContent = '物理エンジンを起動できませんでした: ' + P.failed; status.classList.add('err'); return; }
    A.reset();
    SB.Worlds.stage(W);
    W.flush();
    player.pos.set(world.start.x, 0, world.start.z); player.pos.y = world.groundY(player.pos.x, player.pos.z);
    view.yaw = world.start.yaw; player.yaw = view.yaw;
    player.respawnCP = world.checkpoints.find((c) => c.start) || null;
    player.h = P.capsule({ x: player.pos.x, y: player.pos.y + 0.85, z: player.pos.z }, 0.55, 0.28, { motion: 'kinematic', layer: P.L.ACTOR, kind: 'player' });
    hero.group.position.copy(player.pos);
    newShield();
    // はじめる前から立ち姿にしておく（動きを 1 回あてる）
    if (hero.ch) hero.ch.update(0);
    archers.forEach((a) => { if (a.person.ch) a.person.ch.update(0); });
    updateHUD();
    status.textContent = '物理エンジン（Jolt Physics）の準備ができました';
    status.classList.add('ok');
    const btn = document.getElementById('start-btn'); btn.disabled = false; btn.focus();
    SB.booted = true;
    if (MP.ready) MP.ready();
  }
  document.getElementById('clear-again').addEventListener('click', () => { if (MP.replay()) return; sessionStorage.removeItem('sb.mode'); location.reload(); });
  requestAnimationFrame(frame);
  boot();

  // ================= 確かめるための入口（tests/*.json から使う） =================
  function syncVisuals() {
    hero.group.position.copy(player.pos); hero.group.quaternion.setFromAxisAngle(UP, player.yaw);
    if (!shield.broken) { computeShieldPose(); shield.group.position.copy(shield.pos); shield.group.quaternion.copy(shield.quat); }
  }
  SB.test = {
    begin() { SB.testMode = true; started = true; paused = false; showOverlay(null); AU.on = false; },
    setCfg(o) { mergeCfg(CFG, o); updateHUD(); },
    resetStats() { Object.keys(stats).forEach((k) => { stats[k] = 0; }); },
    respawn, remotes, kill(cause) { kill(new V3(0, 0, 1), cause || 'テスト'); },
    place(x, z, yaw, pitch) {
      player.pos.set(x, world.groundY(x, z), z); player.vel.set(0, 0, 0); player.knock.set(0, 0, 0);
      view.yaw = yaw || 0; view.pitch = pitch || 0; player.yaw = view.yaw;
      P.teleport(player.h, { x, y: player.pos.y + 0.85, z });
      if (!shield.broken) { computeShieldPose(); P.teleport(shield.h, shield.pos, shield.quat); }
      syncVisuals();
    },
    guard(on) { if (on) pressGuard(); else releaseGuard(); },
    key(code, on) { keys[code] = !!on; },
    dodge: tryDodge, bash: tryBash, focus: tryFocus,
    run(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { SB.hitstop = 0; if (choosing || cleared) break; tick(1 / 60); } fx.update(1 / 60, arrows); },
    fire(from, opt) {
      opt = opt || {};
      const f = new V3(from[0], from[1], from[2]);
      const t = opt.target ? new V3(opt.target[0], opt.target[1], opt.target[2]) : new V3(player.pos.x, player.pos.y + 1.15, player.pos.z);
      const v = G.aimVelocity(f, t, new V3(), opt.speed || CFG.types.normal.speed, 0, opt.spread || 0, new V3());
      return spawnArrow(f, v, opt.who ? archers.find((a) => a.id === opt.who) : null, { fire: opt.fire });
    },
    heavy(kind, from, vel) { spawnHeavy(kind, new V3(from[0], from[1], from[2]), { x: vel[0], y: vel[1], z: vel[2] }); return hazards.length; },
    choiceOpen() { return A.isOpen(); },
    choiceIds() { return [...document.querySelectorAll('#choice-cards .card-btn .name')].map((e) => e.textContent); },
    choose(i) { A.choose(i); },
    give(id, n) { for (let i = 0; i < (n || 1); i++) A.gain(id, 'test'); onAbilityChanged(); },
    calm(on) { SB.calm = !!on; },
    only(ids) { SB.only = ids ? new Set(ids) : null; },
    siege(id) { const a = archers.find((x) => x.id === id); return a && { state: a.state, pull: +a.pull.toFixed(2), aim: !!(a.aimLine && a.aimLine.visible), marker: a.marker ? a.marker.position.toArray().map((v) => +v.toFixed(2)) : null, firedAt: a.firedAt }; },
    hazardList() { return hazards.map((h) => ({ kind: h.kind, landed: !!h.landed, pos: h.mesh.position.toArray().map((v) => +v.toFixed(2)), marker: h.marker ? h.marker.position.toArray().map((v) => +v.toFixed(2)) : null })); },
    resetAbilities() { A.reset(); onAbilityChanged(); },
    shieldCenter() { return shield.pos.toArray(); },
    shieldNormal() { return shield.normal.toArray(); },
    shieldR() { return shield.r; },
    arrows() { return arrows.map((a) => ({ hit: a.firstHit || '', pos: a.mesh.getWorldPosition(new V3()).toArray().map((v) => +v.toFixed(1)), state: a.state, touched: a.touchedShield, parried: a.parried, returned: a.returned, fire: a.fire, speed0: a.speed0, who: a.who && a.who.id })); },
    archers() { return archers.filter((a) => !a.off).map((a) => ({ id: a.id, type: a.typeKey, alive: a.alive, spawned: a.spawned, state: a.state, x: +a.x.toFixed(2), y: +a.y.toFixed(2), z: +a.z.toFixed(2), speed: typeOf(a).speed, interval: typeOf(a).interval })); },
    archerTypes() { return archers.map((a) => ({ tower: a.id, type: a.typeKey, speed: typeOf(a).speed, interval: typeOf(a).interval })); },
    checkpoints() { return world.checkpoints.map((c) => ({ id: c.id, x: c.x, z: c.z, y: c.y, offer: c.offer, claimed: c.claimed })); },
    state() {
      return {
        mode: SB.mode, dead: player.dead, cause: player.cause, pos: player.pos.toArray().map((v) => +v.toFixed(3)), knock: +player.knock.length().toFixed(2),
        shieldBroken: shield.broken, shieldHits: shield.stuck.length, shieldDamage: shield.damage, shieldUsed: shieldUsed(), shieldHP: shieldHP(), shieldR: +shield.r.toFixed(3),
        guardT: player.guardT, respawn: player.respawnCP && player.respawnCP.id, amulets: player.amulets, choosing, cleared,
        abilities: Object.assign({}, A.lv), history: A.history.slice(), stats: Object.assign({}, stats),
        flying: arrows.filter((a) => a.state === 'fly').length, hazards: hazards.length, bodies: P.bodyCount, focus: +SB.focusT.toFixed(2),
        cooldowns: { dodge: +player.dodgeCd.toFixed(2), bash: +player.bashCd.toFixed(2), focus: +player.focusCd.toFixed(2) },
        house: world.house && { x: world.house.x, doorZ: world.house.doorZ }, sectionIdx,
      };
    },
    playerOnScreen() { updateCamera(0); camera.updateMatrixWorld(); const v = player.pos.clone(); v.y += 1.1; const d = camera.position.distanceTo(v); v.project(camera); return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), dist: +d.toFixed(2) }; },
    perf(n, frames) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 10;
        const f = new V3(player.pos.x + Math.cos(a) * r, player.pos.y + 6 + Math.random() * 6, player.pos.z + Math.sin(a) * r);
        spawnArrow(f, new V3(G.rnd(1), 0.9, G.rnd(1)).normalize().multiplyScalar(30));
      }
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) { tick(1 / 60); fx.update(1 / 60, arrows); }
      const upd = (performance.now() - t0) / frames;
      updateCamera(0);
      const t1 = performance.now();
      for (let i = 0; i < 20; i++) renderer.render(scene, camera);
      return { updateMs: +upd.toFixed(2), renderMs: +((performance.now() - t1) / 20).toFixed(2), flying: arrows.filter((x) => x.state === 'fly').length, bodies: P.bodyCount, archers: archers.length };
    },
  };
})();
