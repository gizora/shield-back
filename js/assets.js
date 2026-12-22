// 埋め込んだ CC0 素材（js/asset-data.js）から形を作る
// SB.Assets.has(name) / geo(name) / mesh(name, opts)
// - 形は名前ごとに 1 回だけ作り、使い回す（同じ形の木を何百本置いても軽い）
// - 色は頂点の色（sRGB で入っているので、描画用に直線の色に直す）
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const DATA = SB.ASSET_DATA || {};
  const cache = {};
  let mat = null;
  const b64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) LIN[i] = toLin(i / 255);

  const A = (SB.Assets = {
    has: (name) => !!DATA[name],
    info: (name) => DATA[name] && { min: DATA[name].min, max: DATA[name].max, pivot: DATA[name].pivot || null, n: DATA[name].n },
    size(name) { const d = DATA[name]; return d ? [d.max[0] - d.min[0], d.max[1] - d.min[1], d.max[2] - d.min[2]] : [1, 1, 1]; },
    // 形（原点は素材の原点のまま。Kenney の素材はだいたい足もとの中心）
    geo(name) {
      if (cache[name]) return cache[name];
      const d = DATA[name];
      if (!d) return null;
      const q = new Uint16Array(b64(d.p).buffer), c = b64(d.c);
      const pos = new Float32Array(q.length), col = new Float32Array(c.length);
      for (let i = 0; i < q.length; i++) { const k = i % 3; pos[i] = d.min[k] + (q[i] / 65535) * (d.max[k] - d.min[k]); }
      for (let i = 0; i < c.length; i++) col[i] = LIN[c[i]];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return (cache[name] = g);
    },
    material() {
      if (!mat) mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
      return mat;
    },
    // 置く。opts: scale（数か [x,y,z]）、pos、rotY、shadow（影を落とすか、既定 true）、receive（影を受けるか、既定 true）、parent
    mesh(name, opts) {
      opts = opts || {};
      const g = A.geo(name);
      if (!g) return null;
      const m = new THREE.Mesh(g, opts.material || A.material());
      const s = opts.scale == null ? 1 : opts.scale;
      if (Array.isArray(s)) m.scale.set(s[0], s[1], s[2]); else m.scale.setScalar(s);
      if (opts.pos) m.position.set(opts.pos.x || 0, opts.pos.y || 0, opts.pos.z || 0);
      if (opts.rotY) m.rotation.y = opts.rotY;
      m.castShadow = opts.shadow !== false;
      m.receiveShadow = opts.receive !== false;
      if (opts.parent) opts.parent.add(m);
      return m;
    },
    // 同じ形をたくさん置く（InstancedMesh。木や岩などの飾り用。list は {x,y,z,s,ry,sx,sy,sz}）
    many(name, list, opts) {
      opts = opts || {};
      const g = A.geo(name);
      if (!g || !list.length) return null;
      const im = new THREE.InstancedMesh(g, opts.material || A.material(), list.length);
      const o = new THREE.Object3D();
      list.forEach((t, i) => {
        o.position.set(t.x, t.y || 0, t.z); o.rotation.set(0, t.ry || 0, 0);
        o.scale.set(t.sx || t.s || 1, t.sy || t.s || 1, t.sz || t.s || 1);
        o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      });
      im.castShadow = opts.shadow !== false; im.receiveShadow = opts.receive !== false;
      im.frustumCulled = false; // r149 の InstancedMesh は全体の範囲を計算しないので、見えなくならないように
      return im;
    },
  });
})();
