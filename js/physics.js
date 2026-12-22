// 物理: Jolt Physics（JoltPhysics.js, MIT）
// 矢・盾の破片は本物の剛体として動く。盾と主人公は「動かされる物体（キネマティック）」。
// ぶつかった瞬間は接触リスナーで受け取り、1 コマ進めたあとにゲーム側で処理する。
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const P = (SB.Phys = { ready: false, failed: null, bodyCount: 0, events: [] });
  let J = null, jolt = null, system = null, bi = null;

  // 物体の層: 地面などの動かない物 / 破片 / 矢 / 主人公と盾
  const L = (P.L = { STATIC: 0, DEBRIS: 1, ARROW: 2, ACTOR: 3 });
  const byKey = new Map(); // 物体の番号 → ハンドル

  P.init = async function () {
    try {
      if (typeof window.Jolt !== 'function') throw new Error('Jolt が読み込めませんでした');
      J = P.J = await window.Jolt();
      const settings = new J.JoltSettings();
      settings.mMaxBodies = 4096; settings.mMaxBodyPairs = 16384; settings.mMaxContactConstraints = 8192;
      const pair = new J.ObjectLayerPairFilterTable(4);
      pair.EnableCollision(L.STATIC, L.DEBRIS);
      pair.EnableCollision(L.DEBRIS, L.DEBRIS);
      pair.EnableCollision(L.STATIC, L.ARROW);
      pair.EnableCollision(L.DEBRIS, L.ARROW);
      pair.EnableCollision(L.ARROW, L.ACTOR);
      pair.EnableCollision(L.DEBRIS, L.ACTOR);
      const bpi = new J.BroadPhaseLayerInterfaceTable(4, 2);
      bpi.MapObjectToBroadPhaseLayer(L.STATIC, new J.BroadPhaseLayer(0));
      const bpMove = new J.BroadPhaseLayer(1);
      bpi.MapObjectToBroadPhaseLayer(L.DEBRIS, bpMove);
      bpi.MapObjectToBroadPhaseLayer(L.ARROW, bpMove);
      bpi.MapObjectToBroadPhaseLayer(L.ACTOR, bpMove);
      settings.mObjectLayerPairFilter = pair;
      settings.mBroadPhaseLayerInterface = bpi;
      settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bpi, 2, pair, 4);
      jolt = new J.JoltInterface(settings);
      J.destroy(settings);
      system = jolt.GetPhysicsSystem();
      bi = system.GetBodyInterface();
      const g = new J.Vec3(0, -9.81, 0); system.SetGravity(g); J.destroy(g);

      const cl = new J.ContactListenerJS();
      // 「ぶつからない」組み合わせ（射手の体と、ふつうの矢・重い物など）。高速の矢（LinearCast）にも効くよう、ここで断る
      cl.OnContactValidate = (b1, b2) => {
        if (P.rejectFn) {
          const h1 = byKey.get(keyOfPtr(b1)), h2 = byKey.get(keyOfPtr(b2));
          if (h1 && h2 && P.rejectFn(h1, h2)) return J.ValidateResult_RejectAllContactsForThisBodyPair;
        }
        return J.ValidateResult_AcceptAllContactsForThisBodyPair;
      };
      cl.OnContactAdded = onContact;
      cl.OnContactPersisted = () => {};
      cl.OnContactRemoved = () => {};
      system.SetContactListener(cl);
      P.ready = true;
      return true;
    } catch (e) {
      P.failed = String((e && e.message) || e);
      P.ready = false;
      return false;
    }
  };

  function keyOfPtr(ptr) { return J.wrapPointer(ptr, J.Body).GetID().GetIndexAndSequenceNumber(); }

  function onContact(b1, b2, manPtr, setPtr) {
    const h1 = byKey.get(keyOfPtr(b1)), h2 = byKey.get(keyOfPtr(b2));
    if (!h1 || !h2) return;
    const man = J.wrapPointer(manPtr, J.ContactManifold);
    const n = man.mWorldSpaceNormal, base = man.mBaseOffset;
    let px = base.GetX(), py = base.GetY(), pz = base.GetZ();
    const pts = man.mRelativeContactPointsOn1;
    if (pts.size() > 0) { const r = pts.at(0); px += r.GetX(); py += r.GetY(); pz += r.GetZ(); }
    const ev = { a: h1, b: h2, n: { x: n.GetX(), y: n.GetY(), z: n.GetZ() }, p: { x: px, y: py, z: pz } };
    // 「すり抜けて検知だけする」組み合わせ（主人公の体・射手の体など。ゲーム側が決める）
    if (P.sensorFn && P.sensorFn(h1, h2)) {
      const set = J.wrapPointer(setPtr, J.ContactSettings);
      set.mIsSensor = true;
    }
    P.events.push(ev);
  }

  // ---- 物体を作る ----
  // o: { motion: 'static' | 'dynamic' | 'kinematic', layer, mass, fast, friction, restitution, kind, ref }
  function create(shape, pos, quat, o) {
    const motion = o.motion === 'static' ? J.EMotionType_Static : o.motion === 'kinematic' ? J.EMotionType_Kinematic : J.EMotionType_Dynamic;
    const layer = o.layer != null ? o.layer : (o.motion === 'static' ? L.STATIC : L.DEBRIS);
    const p = new J.RVec3(pos.x, pos.y, pos.z);
    const q = new J.Quat(quat ? quat.x : 0, quat ? quat.y : 0, quat ? quat.z : 0, quat ? quat.w : 1);
    const cs = new J.BodyCreationSettings(shape, p, q, motion, layer);
    cs.mFriction = o.friction == null ? 0.6 : o.friction;
    cs.mRestitution = o.restitution == null ? 0.2 : o.restitution;
    cs.mLinearDamping = o.linearDamping == null ? 0.0 : o.linearDamping;
    cs.mAngularDamping = o.angularDamping == null ? 0.2 : o.angularDamping;
    if (o.fast) cs.mMotionQuality = J.EMotionQuality_LinearCast;
    if (o.mass) {
      cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
      cs.mMassPropertiesOverride.mMass = o.mass;
    }
    const body = bi.CreateBody(cs);
    J.destroy(cs); J.destroy(p); J.destroy(q);
    const id = body.GetID();
    bi.AddBody(id, motion === J.EMotionType_Static ? J.EActivation_DontActivate : J.EActivation_Activate);
    const h = { body, id, key: id.GetIndexAndSequenceNumber(), kind: o.kind || '', ref: o.ref || null, alive: true };
    byKey.set(h.key, h);
    P.bodyCount++;
    if (o.vel) P.setVelocity(h, o.vel, o.ang);
    return h;
  }

  P.box = function (pos, quat, hx, hy, hz, o) {
    const v = new J.Vec3(hx, hy, hz);
    const shape = new J.BoxShape(v, Math.min(0.05, hx * 0.2, hy * 0.2, hz * 0.2), null);
    J.destroy(v);
    return create(shape, pos, quat, o || {});
  };
  // 円柱（軸は自分の y 方向）
  P.cylinder = function (pos, quat, halfH, r, o) {
    return create(new J.CylinderShape(halfH, r, Math.min(0.02, halfH * 0.4, r * 0.2), null), pos, quat, o || {});
  };
  // カプセル（軸は自分の y 方向）
  P.capsule = function (pos, halfH, r, o) {
    return create(new J.CapsuleShape(halfH, r, null), pos, null, o || {});
  };
  // 球（石・大岩）
  P.sphere = function (pos, r, o) {
    return create(new J.SphereShape(r, null), pos, null, o || {});
  };
  // 凸形（頂点の配列 [{x,y,z}] から）
  P.convex = function (pos, quat, points, o) {
    const st = new J.ConvexHullShapeSettings();
    points.forEach((pt) => { const v = new J.Vec3(pt.x, pt.y, pt.z); st.mPoints.push_back(v); J.destroy(v); });
    const res = st.Create();
    if (!res.IsValid()) { J.destroy(st); return P.box(pos, quat, 0.1, 0.03, 0.1, o); }
    const h = create(res.Get(), pos, quat, o || {});
    J.destroy(st);
    return h;
  };

  P.remove = function (h) {
    if (!h || !h.alive) return;
    h.alive = false;
    byKey.delete(h.key);
    bi.RemoveBody(h.id); bi.DestroyBody(h.id);
    P.bodyCount--;
  };
  P.setVelocity = function (h, vel, ang) {
    if (!h || !h.alive) return;
    if (vel) { const v = new J.Vec3(vel.x, vel.y, vel.z); bi.SetLinearVelocity(h.id, v); J.destroy(v); }
    if (ang) { const v = new J.Vec3(ang.x, ang.y, ang.z); bi.SetAngularVelocity(h.id, v); J.destroy(v); }
    bi.ActivateBody(h.id);
  };
  P.setRotation = function (h, q) {
    const qq = new J.Quat(q.x, q.y, q.z, q.w);
    bi.SetRotation(h.id, qq, J.EActivation_Activate);
    J.destroy(qq);
  };
  P.moveKinematic = function (h, pos, q, dt) {
    if (!h || !h.alive || dt <= 0) return;
    const p = new J.RVec3(pos.x, pos.y, pos.z), qq = new J.Quat(q.x, q.y, q.z, q.w);
    bi.MoveKinematic(h.id, p, qq, dt);
    J.destroy(p); J.destroy(qq);
  };
  P.teleport = function (h, pos, q) {
    if (!h || !h.alive) return;
    const p = new J.RVec3(pos.x, pos.y, pos.z), qq = new J.Quat(q ? q.x : 0, q ? q.y : 0, q ? q.z : 0, q ? q.w : 1), z = new J.Vec3(0, 0, 0);
    bi.SetPositionAndRotation(h.id, p, qq, J.EActivation_Activate);
    bi.SetLinearVelocity(h.id, z); bi.SetAngularVelocity(h.id, z);
    J.destroy(p); J.destroy(qq); J.destroy(z);
  };
  // 位置・向き・速さを読む（out に入れる）
  P.read = function (h, outPos, outQuat) {
    const p = h.body.GetPosition();
    outPos.set(p.GetX(), p.GetY(), p.GetZ());
    if (outQuat) { const q = h.body.GetRotation(); outQuat.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW()); }
  };
  P.velocity = function (h, out) {
    const v = h.body.GetLinearVelocity();
    return out.set(v.GetX(), v.GetY(), v.GetZ());
  };

  // 1 コマ進める（ぶつかった出来事は P.events に溜まる）
  P.step = function (dt) {
    if (!P.ready || dt <= 0) return;
    jolt.Step(dt, dt > 1 / 45 ? 2 : 1);
  };
})();
