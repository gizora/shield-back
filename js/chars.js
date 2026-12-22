// 骨で動く人の形（Quaternius「Ultimate Animated Character Pack」CC0 を GLB にしたもの）
// データは js/char-data.js（tools/build-assets.js で作る）。読み込めないときは SB.Chars.has が false で、今までの箱の人を使う。
// SB.Chars.make(kind, { height, colors }) → 1 体分:
//   group（足もとが原点・-z が正面）、play(名前)、move(速さ)、update(dt)、aim(骨, 子の骨, 目標の位置)、attach(骨, 物)、paint(材質名, 色)
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const PATH = { translation: 'position', rotation: 'quaternion', scale: 'scale' };
  const cache = {};
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const _a = new V3(), _b = new V3(), _c = new V3(), _q = new Q(), _qp = new Q(), _qd = new Q();

  // 1 種類につき 1 回だけ: 形・材質の値・動きを取り出す（同じ種類の人みんなで使い回す）
  function template(kind) {
    if (cache[kind]) return cache[kind];
    const s = atob(SB.CHAR_DATA[kind]), u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    const buf = u8.buffer, dv = new DataView(buf), jl = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
    const b0 = 20 + jl + 8, bin = buf.slice(b0, b0 + dv.getUint32(20 + jl, true));
    const acc = (i) => {
      const a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = CT[a.componentType], n = NC[a.type];
      const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || 0;
      if (stride && stride !== n * T.BYTES_PER_ELEMENT) { // 間隔をあけて並んでいるとき
        const out = new T(a.count * n), src = new DataView(bin);
        const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
        for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = src[get](off + k * stride + c * T.BYTES_PER_ELEMENT, true);
        return { arr: out, n, norm: !!a.normalized };
      }
      return { arr: new T(bin.slice(off, off + a.count * n * T.BYTES_PER_ELEMENT)), n, norm: !!a.normalized };
    };
    const attr = (i) => { const a = acc(i); return new THREE.BufferAttribute(a.arr, a.n, a.norm); };
    const prims = [];
    json.nodes.forEach((n, ni) => {
      if (n.mesh == null) return;
      json.meshes[n.mesh].primitives.forEach((p) => {
        const g = new THREE.BufferGeometry(), A = p.attributes;
        g.setAttribute('position', attr(A.POSITION));
        if (A.NORMAL != null) g.setAttribute('normal', attr(A.NORMAL));
        if (A.JOINTS_0 != null) g.setAttribute('skinIndex', attr(A.JOINTS_0));
        if (A.WEIGHTS_0 != null) g.setAttribute('skinWeight', attr(A.WEIGHTS_0));
        if (p.indices != null) g.setIndex(attr(p.indices));
        prims.push({ node: ni, geo: g, mat: p.material, skin: n.skin });
      });
    });
    const mats = (json.materials || []).map((m) => { const p = m.pbrMetallicRoughness || {}; return { name: m.name || '', color: p.baseColorFactor || [1, 1, 1, 1] }; });
    const names = json.nodes.map((n, i) => THREE.PropertyBinding.sanitizeNodeName(n.name || 'node' + i));
    const clips = {};
    (json.animations || []).forEach((an) => {
      const tracks = an.channels.filter((c) => PATH[c.target.path]).map((c) => {
        const sm = an.samplers[c.sampler], prop = PATH[c.target.path];
        const T = prop === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        return new T(names[c.target.node] + '.' + prop, Array.from(acc(sm.input).arr), Array.from(acc(sm.output).arr));
      });
      clips[an.name] = new THREE.AnimationClip(an.name, -1, tracks);
    });
    const skins = (json.skins || []).map((sk) => ({ joints: sk.joints, ibm: acc(sk.inverseBindMatrices).arr }));
    cache[kind] = { json, prims, mats, names, clips, skins, height: null };
    return cache[kind];
  }

  const matCache = {};
  function matFor(key, rgb) {
    if (matCache[key]) return matCache[key];
    return (matCache[key] = new THREE.MeshLambertMaterial({ color: new THREE.Color(rgb[0], rgb[1], rgb[2]), flatShading: true }));
  }

  SB.Chars = {
    has: (kind) => !!(SB.CHAR_DATA && SB.CHAR_DATA[kind]),
    // opts.height: 背の高さ（m）。opts.colors: { 材質名: [r,g,b]（直線の色） }。opts.tag: 材質を使い回す組の名前
    make(kind, opts) {
      opts = opts || {};
      const T = template(kind), json = T.json;
      const joint = new Set(); T.skins.forEach((s) => s.joints.forEach((j) => joint.add(j)));
      const nodes = json.nodes.map((n, i) => {
        const o = joint.has(i) ? new THREE.Bone() : new THREE.Group();
        o.name = T.names[i];
        if (n.translation) o.position.fromArray(n.translation);
        if (n.rotation) o.quaternion.fromArray(n.rotation);
        if (n.scale) o.scale.fromArray(n.scale);
        return o;
      });
      json.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
      const model = new THREE.Group();
      json.scenes[json.scene || 0].nodes.forEach((i) => model.add(nodes[i]));
      const tag = opts.tag || kind, meshes = [];
      T.prims.forEach((p) => {
        const mv = T.mats[p.mat] || { name: '', color: [0.5, 0.5, 0.5] }, c = (opts.colors && opts.colors[mv.name]) || mv.color;
        const mat = matFor(tag + ':' + mv.name, c);
        const mesh = p.skin != null ? new THREE.SkinnedMesh(p.geo, mat) : new THREE.Mesh(p.geo, mat);
        mesh.userData.skin = p.skin; mesh.userData.matName = mv.name; mesh.castShadow = true; mesh.receiveShadow = false;
        nodes[p.node].add(mesh); meshes.push(mesh);
      });
      model.updateMatrixWorld(true);
      meshes.forEach((m) => {
        if (m.userData.skin == null) return;
        const s = T.skins[m.userData.skin], bones = s.joints.map((j) => nodes[j]);
        m.bind(new THREE.Skeleton(bones, bones.map((b, k) => new THREE.Matrix4().fromArray(s.ibm, k * 16))), m.matrixWorld);
      });
      // 背の高さ（立った形の頂点の範囲）を 1 回だけ測る
      if (T.height == null) {
        const box = new THREE.Box3();
        meshes.forEach((m) => { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); });
        T.height = box.max.y - box.min.y; T.minY = box.min.y;
        const sph = box.getBoundingSphere(new THREE.Sphere()); sph.radius *= 1.25;
        T.sphere = sph;
      }
      meshes.forEach((m) => { const sp = T.sphere.clone(); sp.applyMatrix4(new THREE.Matrix4().copy(m.matrixWorld).invert()); m.geometry.boundingSphere = sp; });
      const k = (opts.height || 1.8) / T.height;
      model.scale.setScalar(k); model.position.y = -T.minY * k;
      model.rotation.y = Math.PI; // 素材は +z が正面なので、ゲームの正面（-z）に向ける
      const group = new THREE.Group(); group.add(model);
      const bones = {}; nodes.forEach((o) => { if (o.isBone) bones[o.name] = o; });
      const mixer = new THREE.AnimationMixer(model), actions = {};
      Object.keys(T.clips).forEach((n) => { actions[n] = mixer.clipAction(T.clips[n]); });
      ['Idle', 'Walk'].forEach((n) => { if (actions[n]) { actions[n].play(); actions[n].setEffectiveWeight(n === 'Idle' ? 1 : 0); } });
      let once = null;
      const ch = {
        kind, group, model, bones, mixer, actions, meshes, scale: k,
        // 立つ⇔歩くを速さでまぜる（speed は m/秒）
        move(speed) {
          if (once) return;
          const w = Math.min(1, speed / 1.4);
          if (actions.Walk) { actions.Walk.setEffectiveWeight(w); actions.Walk.timeScale = Math.max(0.7, Math.min(2.8, speed / 2.0)); }
          if (actions.Idle) actions.Idle.setEffectiveWeight(1 - w);
        },
        // 1 回だけの動き（殴る・倒れる・喜ぶ）。hold なら最後の形で止める
        play(name, hold) {
          const a = actions[name]; if (!a) return;
          if (once && once !== a) once.stop();
          a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = !!hold; a.setEffectiveWeight(1); a.play(); once = a;
          if (actions.Idle) actions.Idle.setEffectiveWeight(0); if (actions.Walk) actions.Walk.setEffectiveWeight(0);
        },
        stopOnce() { if (once) { once.stop(); once = null; } if (actions.Idle) actions.Idle.setEffectiveWeight(1); },
        update(dt) {
          mixer.update(dt);
          if (once && !once.isRunning() && !once.clampWhenFinished) { once.stop(); once = null; }
          model.updateMatrixWorld(true);
        },
        // 骨（bone）から子の骨（child）への向きが、目標（世界の位置）を向くように骨を回す。w は混ぜる割合
        aim(boneName, childName, target, w) {
          const b = bones[boneName], c = bones[childName]; if (!b || !c) return;
          b.getWorldPosition(_a); c.getWorldPosition(_b);
          _b.sub(_a).normalize(); _c.copy(target).sub(_a).normalize();
          _qd.setFromUnitVectors(_b, _c);
          if (w != null && w < 1) _qd.slerp(_q.identity(), 1 - w);
          b.getWorldQuaternion(_q); b.parent.getWorldQuaternion(_qp);
          b.quaternion.copy(_qp.invert().multiply(_qd.multiply(_q)));
          b.updateMatrixWorld(true);
        },
        // 骨に物をつける（骨の大きさの影響を打ち消す）
        attach(boneName, obj) { const b = bones[boneName]; if (!b) return false; group.updateMatrixWorld(true); b.add(obj); obj.scale.multiplyScalar(1 / b.getWorldScale(_a).x); return true; },
        // 色を変える（材質は組ごとに使い回す）
        paint(tagName, colors) {
          meshes.forEach((m) => { const c = colors[m.userData.matName]; if (c) m.material = matFor(tagName + ':' + m.userData.matName, c); });
        },
        boneWorld(name, out) { const b = bones[name]; return b ? b.getWorldPosition(out) : null; },
      };
      return ch;
    },
  };
})();
