// 土台: 描画の準備・色・人の形・矢の形・エフェクト・計算の道具
// ほかのファイルからは SB.G を通して使う
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const G = (SB.G = SB.G || {});
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const UP = (G.UP = new V3(0, 1, 0)), ZAX = (G.ZAX = new V3(0, 0, 1));
  if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false; // 色を正しく（白っぽくならないように）

  // ---- 描画 ----
  const canvas = document.getElementById('view');
  const renderer = (G.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  G.canvas = canvas;

  const scene = (G.scene = new THREE.Scene());
  const SKY = 0xb4cfe3;
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 60, 200);
  G.camera = new THREE.PerspectiveCamera(62, 1, 0.05, 600);

  scene.add(new THREE.HemisphereLight(0xe4f0ff, 0x5d6b3c, 0.72));
  const sun = (G.sun = new THREE.DirectionalLight(0xfff0d6, 1.15));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // 空（上ほど青い半球。カメラについていく）
  G.sky = (function () {
    const g = new THREE.SphereGeometry(450, 24, 12);
    const col = [], pos = g.attributes.position, top = new THREE.Color(0x6f9fd0), hor = new THREE.Color(0xd8e6ee), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const t = Math.max(0, pos.getY(i) / 450); c.copy(hor).lerp(top, Math.pow(t, 0.6)); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    m.renderOrder = -2; scene.add(m);
    // 遠くの山なみ（空といっしょにカメラについていく。遠いほど空の色に近い青）と、ゆっくり流れる雲
    let seed = 11; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const far = new THREE.Group(); m.add(far);
    const mtPos = [], mtCol = [], cc = new THREE.Color();
    const ring = (R, n, hMin, hMax, tone) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r() * 0.2, h = hMin + r() * (hMax - hMin), w = h * (1.3 + r() * 1.2);
        const cx = Math.cos(a) * R, cz = Math.sin(a) * R, tx = -Math.sin(a), tz = Math.cos(a);
        // 山 1 つ = 横に広い三角の面を数枚（低いポリゴン）
        const peaks = [[-w * 0.5, 0], [-w * 0.18, h * (0.55 + r() * 0.2)], [w * 0.05, h], [w * 0.3, h * (0.5 + r() * 0.25)], [w * 0.55, 0]];
        for (let k = 0; k < peaks.length - 1; k++) {
          const [u0, v0] = peaks[k], [u1, v1] = peaks[k + 1];
          const P = (u, v) => [cx + tx * u, v - 6, cz + tz * u];
          const shade = tone[2] + (k % 2 ? -0.03 : 0.02) + r() * 0.02;
          cc.setHSL(tone[0], tone[1], shade).convertSRGBToLinear();
          for (const p of [P(u0, v0), P(u1, v1), P(u0, 0), P(u1, v1), P(u1, 0), P(u0, 0)]) { mtPos.push(p[0], p[1], p[2]); mtCol.push(cc.r, cc.g, cc.b); }
          if (v0 > 0 && v1 > 0 && h > 60) { // 雪の頂
            cc.setHSL(0.58, 0.15, 0.9).convertSRGBToLinear();
            const s0 = Math.max(v0, h * 0.8), s1 = Math.max(v1, h * 0.8);
            if (v0 > h * 0.8 || v1 > h * 0.8) for (const p of [P(u0, v0 + 0.3), P(u1, v1 + 0.3), P(u0, Math.min(v0, s0) - 6), P(u1, v1 + 0.3), P(u1, Math.min(v1, s1) - 6), P(u0, Math.min(v0, s0) - 6)]) { mtPos.push(p[0], p[1], p[2]); mtCol.push(cc.r, cc.g, cc.b); }
          }
        }
      }
    };
    ring(420, 26, 45, 110, [0.59, 0.25, 0.66]);
    ring(360, 22, 22, 55, [0.42, 0.18, 0.5]);
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(mtPos, 3)); mg.setAttribute('color', new THREE.Float32BufferAttribute(mtCol, 3));
    const mts = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, side: THREE.DoubleSide }));
    mts.renderOrder = -1; far.add(mts);
    // 雲: 白い低ポリの玉を数個ずつ寄せる。上は明るく、下は少し灰色
    const clouds = new THREE.Group(); m.add(clouds);
    const cg = new THREE.IcosahedronGeometry(1, 1), cm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.95, depthWrite: false });
    { const p = cg.attributes.position, col = []; for (let i = 0; i < p.count; i++) { const t = p.getY(i) * 0.5 + 0.5; cc.setRGB(0.8 + 0.2 * t, 0.84 + 0.16 * t, 0.9 + 0.1 * t).convertSRGBToLinear(); col.push(cc.r, cc.g, cc.b); } cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); }
    for (let i = 0; i < 24; i++) {
      const a = r() * Math.PI * 2, R = 200 + r() * 170, y = 70 + r() * 70, c = new THREE.Group();
      c.position.set(Math.cos(a) * R, y, Math.sin(a) * R); c.lookAt(0, y, 0);
      const n = 4 + Math.floor(r() * 5), len = 14 + r() * 26;
      for (let k = 0; k < n; k++) {
        const b = new THREE.Mesh(cg, cm), s = 5 + r() * 8 * (1 - Math.abs(k / (n - 1) - 0.5));
        b.scale.set(s * 1.4, s * 0.7, s); b.position.set((k / (n - 1) - 0.5) * len, r() * 3, r() * 6 - 3); b.renderOrder = -1; c.add(b);
      }
      clouds.add(c);
    }
    G.clouds = clouds;
    return m;
  })();

  // ---- 色（ローポリの平らな面） ----
  const lam = (G.lam = (color, extra) => new THREE.MeshLambertMaterial(Object.assign({ color, flatShading: true }, extra || {})));
  G.M = {
    wood: lam(0x8a6038), woodDark: lam(0x5e3f22), plank: lam(0x9c7146), stone: lam(0x8d8a83), stoneDark: lam(0x6f6c66), stoneLight: lam(0xa9a59c),
    rock: lam(0x7b7a74), cliff: lam(0x8a7f6c), cliffDark: lam(0x6b6152), grass: lam(0x5f8f3e), dirt: lam(0xa58a5f),
    leaf: lam(0x4f7d39), leaf2: lam(0x6a9443), leafDark: lam(0x3b6430), trunk: lam(0x5a3d25),
    skin: lam(0xe2b48c), tunic: lam(0x3c6ea6), pants: lam(0x4f4336), hair: lam(0x4a2f1d), boot: lam(0x3b2c20),
    metal: lam(0x9aa0a6), metalDark: lam(0x55595e), plaster: lam(0xe9dfc8), roof: lam(0x9a4a32), roofDark: lam(0x7a3826),
    door: lam(0x6a4426), window: new THREE.MeshBasicMaterial({ color: 0xffd58a }),
  };

  G.mulberry = function (a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  G.rnd = (s) => (Math.random() - 0.5) * s;
  G.fwd = (yaw, out) => out.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  G.rightOf = (yaw, out) => out.set(Math.cos(yaw), 0, -Math.sin(yaw));
  G.angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  G.smooth = (t) => t * t * (3 - 2 * t);

  // ---- 人の形（箱を組み合わせる。足もとが原点・-z が正面） ----
  G.makePerson = function (mat) {
    const g = new THREE.Group(), parts = { cloth: [] };
    const box = (w, h, d, m) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.castShadow = true; return me; };
    for (const side of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(0.11 * side, 0.82, 0);
      const leg = box(0.17, 0.7, 0.19, mat.pants || G.M.pants); leg.position.y = -0.35;
      const boot = box(0.19, 0.14, 0.26, G.M.boot); boot.position.set(0, -0.75, -0.03);
      hip.add(leg, boot); g.add(hip); parts[side < 0 ? 'legL' : 'legR'] = hip;
      const sh = new THREE.Group(); sh.position.set(0.31 * side, 1.38, 0);
      const arm = box(0.13, 0.58, 0.13, mat.tunic); arm.position.y = -0.29; parts.cloth.push(arm);
      const hand = box(0.12, 0.12, 0.12, G.M.skin); hand.position.y = -0.62;
      sh.add(arm, hand); g.add(sh); parts[side < 0 ? 'armL' : 'armR'] = sh;
    }
    const torso = box(0.48, 0.62, 0.27, mat.tunic); torso.position.y = 1.12; g.add(torso); parts.cloth.push(torso);
    const belt = box(0.5, 0.08, 0.29, G.M.boot); belt.position.y = 0.86; g.add(belt);
    const head = box(0.27, 0.29, 0.27, G.M.skin); head.position.y = 1.6; g.add(head);
    const hair = box(0.29, 0.1, 0.29, mat.hair || G.M.hair); hair.position.y = 1.76; g.add(hair);
    if (mat.hood) { const hood = box(0.31, 0.24, 0.31, mat.hood); hood.position.set(0, 1.66, 0.03); g.add(hood); parts.hood = hood; }
    parts.head = head;
    return { group: g, parts };
  };

  let _glow = null;
  G.glowTex = function () {
    if (_glow) return _glow;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (_glow = new THREE.CanvasTexture(c));
  };

  // ---- 矢の形（1 つの形にまとめて軽くする） ----
  let arrowGeo = null;
  const arrowMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  G.ARROW_TIP = 0.49; // 矢の中心から先端まで
  G.buildArrowMesh = function () {
    if (!arrowGeo) {
      const parts = [];
      const add = (geo, color) => { geo = geo.toNonIndexed(); const c = new THREE.Color(color), n = geo.attributes.position.count, cols = []; for (let i = 0; i < n; i++) cols.push(c.r, c.g, c.b); geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); parts.push(geo); };
      const shaft = new THREE.CylinderGeometry(0.011, 0.011, 0.8, 5); shaft.rotateX(Math.PI / 2); add(shaft, 0xc9a26b);
      const head = new THREE.ConeGeometry(0.03, 0.1, 4); head.rotateX(Math.PI / 2); head.translate(0, 0, 0.44); add(head, 0x6c7178);
      const f1 = new THREE.BoxGeometry(0.003, 0.075, 0.15); f1.translate(0, 0, -0.33); add(f1, 0xf2efe6);
      const f2 = new THREE.BoxGeometry(0.075, 0.003, 0.15); f2.translate(0, 0, -0.33); add(f2, 0xb8322c);
      const pos = [], nor = [], col = [];
      parts.forEach((g) => { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); col.push(...g.attributes.color.array); });
      arrowGeo = new THREE.BufferGeometry();
      arrowGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      arrowGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      arrowGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    }
    const m = new THREE.Mesh(arrowGeo, arrowMat); m.castShadow = true;
    return m;
  };

  // ---- ねらい: 速さ speed で target に当たる向き（重力の山なり・先読み・ばらつき） ----
  const _ap = new V3(), _u = new V3(), _w = new V3();
  G.aimVelocity = function (from, target, tvel, speed, lead, spreadDeg, out) {
    const g = 9.81; let t = from.distanceTo(target) / speed, theta = 0, dx = 0, dz = 0, h = 0.001;
    for (let i = 0; i < 4; i++) {
      _ap.copy(target).addScaledVector(tvel, t * lead);
      dx = _ap.x - from.x; dz = _ap.z - from.z; const y = _ap.y - from.y; h = Math.hypot(dx, dz) || 0.001;
      const v2 = speed * speed, disc = v2 * v2 - g * (g * h * h + 2 * y * v2);
      theta = disc < 0 ? Math.PI / 4 : Math.atan((v2 - Math.sqrt(disc)) / (g * h));
      t = h / (speed * Math.cos(theta));
    }
    out.set((dx / h) * Math.cos(theta), Math.sin(theta), (dz / h) * Math.cos(theta));
    if (spreadDeg > 0) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spreadDeg * Math.PI / 180;
      _u.crossVectors(out, Math.abs(out.y) > 0.9 ? ZAX : UP).normalize(); _w.crossVectors(out, _u);
      out.multiplyScalar(Math.cos(r)).addScaledVector(_u, Math.sin(r) * Math.cos(a)).addScaledVector(_w, Math.sin(r) * Math.sin(a));
    }
    return out.normalize().multiplyScalar(speed);
  };

  // ---- エフェクト（火花・木くず・土ぼこり・炎・はじきの輪・矢の軌跡） ----
  G.fx = (function () {
    const _t = new V3();
    function system(n, size, additive) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3).fill(-999), col = new Float32Array(n * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, map: additive ? G.glowTex() : null });
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
      const ps = []; for (let i = 0; i < n; i++) ps.push({ life: 0, max: 1, v: new V3(), p: new V3(), c: new THREE.Color(), g: 9.8 });
      let next = 0;
      return {
        emit(p, v, color, life, g) { const q = ps[next]; next = (next + 1) % n; q.p.copy(p); q.v.copy(v); q.c.set(color); q.life = q.max = life; q.g = g; },
        update(dt) {
          for (let i = 0; i < n; i++) {
            const q = ps[i];
            if (q.life <= 0) { pos[i * 3 + 1] = -999; continue; }
            q.life -= dt; q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt);
            const k = Math.max(0, q.life / q.max);
            pos[i * 3] = q.p.x; pos[i * 3 + 1] = q.p.y; pos[i * 3 + 2] = q.p.z;
            col[i * 3] = q.c.r * k; col[i * 3 + 1] = q.c.g * k; col[i * 3 + 2] = q.c.b * k;
          }
          geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
        },
      };
    }
    const spark = system(400, 0.14, true), chip = system(320, 0.07, false), flame = system(300, 0.16, true);
    const rings = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.4, 28), new THREE.MeshBasicMaterial({ color: 0xffe39a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; scene.add(m); rings.push({ m, t: 1 });
    }
    const MAXSEG = 160 * 6;
    const tpos = new Float32Array(MAXSEG * 6);
    const tgeo = new THREE.BufferGeometry(); tgeo.setAttribute('position', new THREE.BufferAttribute(tpos, 3));
    const trail = new THREE.LineSegments(tgeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }));
    trail.frustumCulled = false; scene.add(trail);
    const rv = () => new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
    let ringIdx = 0;
    return {
      sparks(p, n, count) { for (let i = 0; i < count; i++) spark.emit(p, rv().multiplyScalar(6).addScaledVector(n, 3 + Math.random() * 4), Math.random() < 0.5 ? 0xffd47a : 0xfff4d0, 0.25 + Math.random() * 0.3, 9.8); },
      chips(p, n, count) { for (let i = 0; i < count; i++) chip.emit(p, rv().multiplyScalar(3).addScaledVector(n, 1.5 + Math.random() * 2), Math.random() < 0.5 ? 0x7a522c : 0xb08452, 0.6 + Math.random() * 0.5, 9.8); },
      dust(p, count, scale) { const s = scale || 1; for (let i = 0; i < count; i++) chip.emit(p, rv().multiplyScalar(1.5 * s).add(_t.set(0, 1 * s, 0)), 0xb59a72, 0.5 + 0.3 * s, 4); },
      stones(p, count) { for (let i = 0; i < count; i++) chip.emit(p, rv().multiplyScalar(4).add(_t.set(0, 2, 0)), 0x8a8680, 0.7, 9.8); },
      flame(p, count) { for (let i = 0; i < count; i++) flame.emit(p, rv().multiplyScalar(0.5).add(_t.set(0, 1.2, 0)), Math.random() < 0.5 ? 0xff8a2a : 0xffc24a, 0.35 + Math.random() * 0.25, -1); },
      ring(p, n, color) { const r = rings[ringIdx++ % rings.length]; r.t = 0; r.m.visible = true; r.m.material.color.set(color || 0xffe39a); r.m.position.copy(p).addScaledVector(n, 0.02); r.m.quaternion.setFromUnitVectors(ZAX, n); },
      update(dt, arrows) {
        spark.update(dt); chip.update(dt); flame.update(dt);
        rings.forEach((r) => { if (!r.m.visible) return; r.t += dt / 0.28; r.m.scale.setScalar(1 + r.t * 3); r.m.material.opacity = Math.max(0, 1 - r.t); if (r.t >= 1) r.m.visible = false; });
        let k = 0;
        for (const ar of arrows) {
          if (ar.state !== 'fly' || ar.trail.length < 2) continue;
          for (let i = 1; i < ar.trail.length && k < MAXSEG; i++, k++) {
            const a = ar.trail[i - 1], b = ar.trail[i];
            tpos.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6);
          }
        }
        tgeo.setDrawRange(0, k * 2); tgeo.attributes.position.needsUpdate = true;
      },
    };
  })();
})();
