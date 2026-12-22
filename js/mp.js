// 友達と遊ぶ: 部屋の画面・協力プレイ・対戦プレイ（敵の配置と憑依）
// ・自分の騎士と盾の当たりは、自分の画面が決める。敵の動きは 1 人（受け持ち）が決めて、撃った矢や岩をみんなに知らせる
//   協力の受け持ち = 部屋を作った人 / 対戦の受け持ち = 敵を置く人
// ・対戦の時間切れと勝敗は、部屋を作った人の画面が決める
(function () {
  'use strict';
  const SB = window.SB, MP = SB.MP, N = SB.Net, G = SB.G, GM = SB.Game, P = SB.Phys, TYPES = SB.ARCHER_TYPES;
  const V3 = THREE.Vector3, { player, view, keys, world, archers, remotes } = GM;
  const $ = (id) => document.getElementById(id);
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d || 0), r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
  const vec = (a, n) => Array.isArray(a) && a.length >= n && a.slice(0, n).every((v) => typeof v === 'number' && isFinite(v));

  // ---- 対戦の決まり ----
  const COST = { normal: 10, thrower: 10, rapid: 15, fire: 15, heavy: 15, crossbow: 25, ballista: 40, catapult: 40, logTrap: 40, boulderTrap: 60 };
  const ORDER = Object.keys(COST), TOWERS = [0, 3, 5], TOWER_COST = 5;
  const budgetFor = (raiders) => 300 + 100 * raiders;
  const ROAM = 3; // 憑依した敵が、置いた場所から動ける距離（m）
  MP.COST = COST; MP.respawnSec = 3;

  const S = (MP.S = { mode: 'coop', keeper: 'p0', place: 300, limit: 600 }); // 部屋の設定（部屋を作った人が決める）
  let phase = 'none', simId = 'p0', t0 = 0, limit = 0, shotNo = 0, sendT = 0, hudT = 0, goalSent = false, order = [];
  const now = () => performance.now() / 1000;
  // 見た目（js/look.js）。自分のはブラウザに保存し、みんなのは届いた物を覚えておく
  const LK = SB.Look, looks = {};
  let myLook = null;
  const loadLook = () => { let o = null; try { o = JSON.parse(localStorage.getItem('shieldback.look') || 'null'); } catch (e) {} return LK.clean(o, N.myId); };
  const nameOf = (id) => { const r = N.roster.find((x) => x.id === id); return r ? r.name : '？'; };
  const left = () => Math.max(0, limit - (now() - t0));
  const isKeeper = () => S.mode === 'vs' && S.keeper === N.myId;

  // ================= 部屋の画面 =================
  let busy = false;
  const err = (m) => { $('room-err').textContent = m || ''; };
  $('mp-name').value = (() => { try { return localStorage.getItem('shieldback.name') || ''; } catch (e) { return ''; } })();
  const myName = () => { const v = $('mp-name').value.trim(); try { localStorage.setItem('shieldback.name', v); } catch (e) {} return v; };
  $('mp-btn').addEventListener('click', () => { GM.AU.init(); GM.showOverlay('room'); render(); $('mp-name').focus(); });
  $('room-back').addEventListener('click', () => leave());
  $('room-make').addEventListener('click', () => connect(() => N.host(myName(), $('mp-word').value)));
  $('room-join').addEventListener('click', () => connect(() => N.join(myName(), $('mp-word').value)));
  $('mp-word').addEventListener('keydown', (e) => { if (e.key === 'Enter' && $('mp-word').value.trim()) $('room-join').click(); });
  $('room-copy').addEventListener('click', () => { try { navigator.clipboard.writeText(N.roomCode).then(() => { $('room-copy').textContent = 'コピーした'; setTimeout(() => { $('room-copy').textContent = 'コピー'; }, 1500); }, () => {}); } catch (e) {} });
  async function connect(fn) {
    if (busy) return; busy = true; err(''); $('room-note').textContent = 'つないでいます…'; render();
    try { await fn(); } catch (e) { err(e.message); }
    busy = false; $('room-note').textContent = ''; render();
    if (N.role) enterLobby();
    if ($('room').classList.contains('show')) (N.role ? $('room-copy') : $('mp-word')).focus();
  }
  MP.connect = connect;
  function leave() {
    if (N.role) N.leave();
    if (phase === 'lobby') exitLobby();
    if (phase !== 'none') { setTimeout(() => location.reload(), 250); return; } // 遊んでいる途中で抜けたら、最初の画面から
    GM.showOverlay('title'); err(''); $('mp-btn').focus();
  }
  $('mp-leave').addEventListener('click', (e) => { e.stopPropagation(); leave(); });
  const setMode = (m) => { if (N.role !== 'host') return; S.mode = m; share(); };
  $('mode-coop').addEventListener('click', () => setMode('coop'));
  $('mode-vs').addEventListener('click', () => setMode('vs'));
  for (const [id, k] of [['set-keeper', 'keeper'], ['set-place', 'place'], ['set-limit', 'limit']]) $(id).addEventListener('change', (e) => { S[k] = k === 'keeper' ? e.target.value : +e.target.value; share(); });
  $('room-start').addEventListener('click', () => MP.start());
  function share() { if (N.role === 'host') { if (!N.roster.some((r) => r.id === S.keeper)) S.keeper = 'p0'; N.send({ t: 'set', s: S }); } render(); }
  function render() {
    const inRoom = !!N.role && N.roster.length > 0 && !busy, host = N.role === 'host';
    $('room-enter').hidden = inRoom; $('room-in').hidden = !inRoom;
    for (const id of ['room-make', 'room-join']) $(id).disabled = busy;
    $('room-back').textContent = inRoom ? '部屋を抜ける' : '戻る';
    if (!inRoom) return;
    $('room-code').textContent = N.roomCode;
    const ul = $('room-list'); ul.innerHTML = '';
    for (let i = 0; i < N.MAX_PLAYERS; i++) {
      const r = N.roster[i], li = document.createElement('li');
      if (r) {
        li.style.setProperty('--c', GM.TEAM[r.id].css); li.textContent = r.name + (r.id === N.myId ? '（自分）' : '');
        const s = document.createElement('small'); s.textContent = [r.id === 'p0' ? '部屋主' : '', S.mode === 'vs' ? (r.id === S.keeper ? '敵を置く' : '攻略する') : ''].filter(Boolean).join('・'); li.appendChild(s);
      } else { li.className = 'empty'; li.textContent = '空き'; }
      ul.appendChild(li);
    }
    for (const m of ['coop', 'vs']) { $('mode-' + m).setAttribute('aria-pressed', String(S.mode === m)); $('mode-' + m).disabled = !host; }
    $('mode-desc').textContent = S.mode === 'coop'
      ? '全員で城を目指す。倒れた人は 3 秒後に、最後に踏んだチェックポイントから復活する。だれかが城門をくぐればクリア。'
      : '1 人が敵のいないステージに敵を置き、ほかの人が攻略する。攻略中、敵を置いた人は敵に憑依して操作できる。時間内に城門をくぐれば攻略側の勝ち。';
    $('vs-set').hidden = S.mode !== 'vs';
    const sel = $('set-keeper'); sel.innerHTML = ''; N.roster.forEach((r) => { const o = document.createElement('option'); o.value = r.id; o.textContent = r.name; sel.appendChild(o); });
    sel.value = S.keeper; $('set-place').value = String(S.place); $('set-limit').value = String(S.limit);
    for (const id of ['set-keeper', 'set-place', 'set-limit']) $(id).disabled = !host;
    $('room-start').hidden = !host; $('room-walk').className = $('room-look').className = 'ghost'; if (!host) $('room-walk').className = ''; $('room-start').disabled = N.roster.length < 2;
    $('room-wait').textContent = host ? (N.roster.length < 2 ? '友達に合言葉を伝えて、入ってくるのを待ってください。' : '') : `${nameOf('p0')} が始めるのを待っています…`;
  }
  N.onRoster = (list) => {
    for (const id in looks) if (!list.some((x) => x.id === id)) delete looks[id];
    if (N.role === 'host' && (phase === 'none' || phase === 'lobby')) share();
    if (phase === 'lobby') syncLobby(); else sendLook();
    if (phase === 'play' || phase === 'place') [...remotes].forEach((r) => { if (!list.some((x) => x.id === r.id)) { GM.removeRemote(r.id); } });
    render(); if (phase === 'lobby' && $('room').classList.contains('show') && document.activeElement === document.body) $('room-walk').focus();
  };
  N.onRoomError = (m) => { if (phase === 'none' || phase === 'lobby') err(m); };
  N.onLeave = (id) => {
    if (phase !== 'place' && phase !== 'play') return;
    if (S.mode === 'vs' && id === S.keeper) finish({ win: 'abort', why: '敵を置く人が抜けたので、終わりにしました' });
    else if (S.mode === 'vs' && !order.some((x) => x !== S.keeper && x !== id && N.roster.some((r) => r.id === x))) finish({ win: 'abort', why: '攻略する人がいなくなったので、終わりにしました' });
  };
  N.onClosed = () => {
    if (S.mode === 'coop' && phase === 'play') {
      // 協力: 部屋主が抜けたら、敵の動きを自分で受け持って、ひとりで続ける
      phase = 'none'; stopNet(); GM.pauseWith('部屋主が抜けました', 'ここからはひとりで続けます。画面をクリックすると続きます。'); return;
    }
    if (phase === 'place' || phase === 'play') { showEnd({ win: 'abort', why: '部屋主との通信が切れました' }); return; }
    if (phase === 'over') return;
    if (phase === 'lobby') { exitLobby(); GM.showOverlay('room'); }
    err('部屋が閉じられました。'); render();
  };

  // ================= ロビー（城の中庭に集まる） =================
  const sendLook = () => { if (N.role && myLook) N.send({ t: 'look', l: LK.pack(myLook) }); };
  let near = null, lookAng = 0, mateList = '';
  function enterLobby() {
    [...remotes].forEach((r) => GM.removeRemote(r.id));
    MP.on = true; MP.sim = false; MP.waiting = false; simId = ''; sendT = 0; near = null; mateList = '';
    GM.lockCfg(true); GM.background(true); leaveBody(); GM.setLobby(true); GM.resetRun({ enemies: false, ghost: false });
    myLook = loadLook(); GM.setLook(myLook);
    const p = world.lobby.start(Math.max(0, +String(N.myId).slice(1) || 0)); GM.putPlayer(p.x, p.z, 0);
    GM.begin(); document.body.classList.add('mp'); setPhase('lobby', 0);
    if (N.role === 'host') { N.locked = false; share(); }
    syncLobby(); GM.showOverlay('room'); render();
  }
  function exitLobby() {
    stopNet(); GM.setLobby(false); phase = 'none'; document.body.dataset.phase = 'none'; myLook = null;
    if (document.pointerLockElement) document.exitPointerLock();
    GM.setLook(null); GM.resetRun({ enemies: true, ghost: false }); GM.toTitle();
  }
  // 部屋にいる人の騎士を並べる（入った・抜けた・名前が届いた）
  function syncLobby() {
    [...remotes].forEach((r) => { if (!N.roster.some((x) => x.id === r.id && x.name === r.name)) GM.removeRemote(r.id); });
    for (const r of N.roster) if (r.id !== N.myId && !remotes.some((x) => x.id === r.id)) GM.addRemote(r.id, r.name, looks[r.id]);
    sendLook(); // 新しく入った人にも届くように、毎回送る
  }
  // マウスの固定がとけた: 見た目の画面でなければ、部屋のメニューを出す
  MP.menu = () => { if (!$('look').classList.contains('show')) { GM.showOverlay('room'); render(); $('room-walk').focus(); } };
  MP.use = () => { if (!near) return; if (near.id === 'look') openLook(); else { MP.menu(); document.exitPointerLock(); } };
  function lobbyHud() {
    const s = world.lobby.spots.find((q) => Math.hypot(player.pos.x - q.x, player.pos.z - q.z) < 2) || null;
    if (s !== near) { near = s; $('lobby-use').hidden = !s; if (s) $('lobby-text').textContent = s.text; }
    const t = `${N.roomCode}|${N.roster.length}|${S.mode}`; if (t === mateList) return; mateList = t;
    $('lobby-code').textContent = N.roomCode; $('lobby-info').textContent = `${N.roster.length} / ${N.MAX_PLAYERS} 人・${S.mode === 'vs' ? '対戦プレイ' : '協力プレイ'}`;
  }
  $('room-walk').addEventListener('click', () => GM.lockPointer());
  $('room-look').addEventListener('click', () => openLook());

  // ---- 見た目を変える画面 ----
  function openLook() {
    for (const k in keys) keys[k] = false;
    // 庭の中央を向いて立つ（カメラが壁に入らないように）
    const dx = -player.pos.x, dz = world.lobby.z - player.pos.z; if (Math.hypot(dx, dz) > 3) player.yaw = view.yaw = Math.atan2(-dx, -dz);
    lookAng = 0.55; buildLook(); GM.showOverlay('look'); if (document.pointerLockElement) document.exitPointerLock();
    $('look-done').focus();
  }
  function buildLook() {
    const box = $('look-rows'); box.innerHTML = '';
    for (const r of LK.ROWS) {
      const g = document.createElement('div'); g.className = 'look-row'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', r.label);
      const h = document.createElement('h3'), now = document.createElement('small'), bar = document.createElement('div'); h.textContent = r.label; h.appendChild(now); g.append(h, bar); box.appendChild(g);
      const btns = r.list.map((it, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.key = r.key; b.dataset.i = i; b.setAttribute('aria-label', `${r.label}: ${it.name}`);
        if (it.css) { b.className = 'sw'; b.style.setProperty('--c', it.css); b.title = it.name; } else { b.className = 'tx'; b.textContent = it.name; }
        b.addEventListener('click', () => { myLook[r.key] = i; mark(); changed(); }); bar.appendChild(b); return b;
      });
      const mark = () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(myLook[r.key] === i))); now.textContent = r.list[myLook[r.key]].name; }; mark();
    }
  }
  function changed() { try { localStorage.setItem('shieldback.look', JSON.stringify(myLook)); } catch (e) {} GM.setLook(myLook); sendLook(); }
  $('look-done').addEventListener('click', () => { GM.showOverlay('room'); $('room-walk').focus(); GM.lockPointer(); });
  $('look-turn').addEventListener('click', () => { lookAng += Math.PI; });
  let drag = false;
  $('look').addEventListener('pointerdown', (e) => { drag = e.target === $('look'); });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', (e) => { if (drag) lookAng -= e.movementX * 0.01; });
  // 見た目の画面では、騎士を前から映す（右のメニューのぶん、少し左に寄せる）
  let camAng = 0;
  MP.lookCamera = function (camera) {
    if (!$('look').classList.contains('show')) { camAng = lookAng; return false; }
    camAng += (lookAng - camAng) * 0.2; const a = player.yaw + camAng, d = 3.5, p = player.pos, sx = -Math.sin(a), sz = -Math.cos(a), k = Math.min(1.1, 0.62 * camera.aspect * 0.8);
    camera.position.set(p.x + sx * d, p.y + 1.45, p.z + sz * d);
    camera.lookAt(p.x + sz * k, p.y + 0.95, p.z - sx * k); return true;
  };

  // ================= 始める・終わる =================
  MP.start = function () {
    if (N.role !== 'host' || N.roster.length < 2 || !SB.booted) return;
    N.locked = true;
    const m = { t: 'start', s: Object.assign({}, S), ids: N.roster.map((r) => r.id) };
    N.send(m); begin(m);
  };
  function readSet(s) {
    if (!s) return; S.mode = s.mode === 'vs' ? 'vs' : 'coop'; S.keeper = /^p[0-3]$/.test(s.keeper) ? s.keeper : 'p0';
    S.place = Math.max(5, Math.min(900, num(s.place, 300))); S.limit = Math.max(5, Math.min(1800, num(s.limit, 600)));
  }
  function begin(m) {
    readSet(m.s); order = m.ids; simId = S.mode === 'vs' ? S.keeper : 'p0';
    [...remotes].forEach((r) => GM.removeRemote(r.id));
    MP.on = true; MP.sim = simId === N.myId; shotNo = 0; goalSent = false; sendT = 0;
    GM.lockCfg(true); GM.setLobby(false); GM.setLook(myLook || (myLook = loadLook())); GM.background(true);
    const vs = S.mode === 'vs', keeper = isKeeper();
    leaveBody(); cam.set(0, 14, 14); mode = 'free'; placedN = 0; pick = 0; tower = 0; mouseDown = false;
    GM.resetRun({ enemies: !vs, ghost: keeper });
    if (keeper) { view.yaw = 0; view.pitch = -0.45; }
    for (const r of N.roster) if (r.id !== N.myId && order.includes(r.id) && !(vs && r.id === S.keeper)) GM.addRemote(r.id, r.name, looks[r.id]);
    GM.begin(); document.body.classList.add('mp');
    setPhase(vs ? 'place' : 'play', vs ? S.place : 0);
    if (vs && !keeper) { MP.waiting = true; GM.showOverlay('wait'); $('wait-who').textContent = `${nameOf(S.keeper)} が敵を置いています`; }
    else enterView(keeper ? '敵を置く時間です' : '協力プレイ、開始！');
    buildPalette(); refreshKeeper();
  }
  function setPhase(p, sec) { phase = p; t0 = now(); limit = sec; document.body.dataset.phase = p; }
  // 画面に入る（マウスを固定する）。ブラウザの決まりで、クリックしていない人は最初に 1 回クリックがいる
  function enterView(text) {
    if (document.pointerLockElement) { GM.showOverlay(null); return; } // ロビーを歩いていた人は、そのまま始まる
    $('pause-title').textContent = text; $('pause-text').textContent = '画面をクリックすると始まります。';
    GM.showOverlay('pause'); GM.lockPointer();
  }
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) setTimeout(() => { $('pause-title').textContent = MP.on ? 'メニュー' : '一時停止中'; $('pause-text').textContent = MP.on ? '友達と遊んでいる間は、ゲームは止まりません。クリックで戻ります。Tab で設定。' : '画面をクリックすると戻ります。Tab で調整パネル。'; }, 100); });
  // 部屋主: 終わりを決めて、みんなに知らせる
  function finish(e) { if (N.role !== 'host' || phase === 'over' || phase === 'none') return; const m = Object.assign({ t: 'end' }, e); N.send(m); N.locked = false; showEnd(m); }
  MP.goal = function () {
    if (goalSent || phase !== 'play') return; goalSent = true;
    if (N.role === 'host') finish({ win: 'attack', who: N.myId }); else N.send({ t: 'goal' });
  };
  function stopNet() { MP.on = false; MP.sim = false; MP.waiting = false; [...remotes].forEach((r) => GM.removeRemote(r.id)); archers.forEach((a) => { a.np = null; a.manual = false; a.aimP = null; if (a.state === 'draw') { a.state = 'idle'; a.pull = 0; } a.timer = 1.5; }); GM.lockCfg(false); GM.background(false); document.body.classList.remove('mp'); }
  function showEnd(m) {
    const used = now() - t0, vs = S.mode === 'vs', keeper = isKeeper(), st = GM.stats, who = m.who ? nameOf(m.who) : '';
    leaveBody(); GM.stop(); setPhase('over', 0); MP.waiting = false; document.body.classList.remove('mp');
    if (m.win === 'attack') { if (world.house && world.house.open) world.house.open(); GM.AU.clear(); }
    let h = 'ただいま！', sub = `${who} が城門をくぐった。クリア！`;
    if (m.win === 'abort') { h = '終わり'; sub = String(m.why || '').slice(0, 60); }
    else if (vs) { const won = (m.win === 'attack') !== keeper; h = won ? '勝ち！' : '負け…'; sub = m.win === 'attack' ? `${who} が城門をくぐった。攻略側の勝ち` : '時間切れ。城を守りきった。敵を置いた人の勝ち'; }
    $('clear-title').textContent = h; $('clear-sub').textContent = sub;
    const rows = [['かかった時間', GM.fmtT(used)]];
    if (vs && keeper) rows.push(['倒した回数', `${kills} 回`], ['残った敵', `${archers.filter((a) => a.placed && a.alive).length} / ${archers.filter((a) => a.placed).length}`]);
    else rows.push(['自分が倒れた回数', `${st.deaths} 回`], ['盾で防いだ矢', `${st.blocked} 本`], ['自分が倒した敵', `${st.archersDown} 人`]);
    $('clear-stats').innerHTML = rows.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('');
    $('clear-again').hidden = true; $('clear-room').hidden = false; $('clear-room').textContent = N.role ? 'ロビーに戻る' : 'タイトルに戻る';
    $('clear').classList.add('show'); $('clear-room').focus();
    kills = 0;
  }
  $('clear-room').addEventListener('click', () => {
    if (!N.role) { location.reload(); return; }
    $('clear').classList.remove('show'); stopNet(); enterLobby(); $('room-walk').focus();
  });

  // ================= 知らせを送る =================
  let kills = 0;
  MP.nextShot = () => ++shotNo;
  MP.send = (m) => N.send(m);
  MP.tellShot = (a, k, p, v, o) => N.send({ t: 'sh', a: a ? a.id : '', k, p: [r3(p.x), r3(p.y), r3(p.z)], v: [r3(v.x), r3(v.y), r3(v.z)], n: o.ni, T: o.T, to: o.to, z: o.maxZ });
  MP.tellDraw = (a) => N.send(a.state === 'draw' ? { t: 'ad', a: a.id, g: a.ctl ? '' : a.tgt === player ? N.myId : a.tgt ? a.tgt.id : '', d: r2(a.need || 1) } : { t: 'ax', a: a.id });
  MP.tellHit = (n, r, p, v) => N.send({ t: 'hit', n, r, p: p && [r3(p.x), r3(p.y), r3(p.z)], v: v && [r3(v.x), r3(v.y), r3(v.z)] });
  function sendState() {
    if (!player.ghost && (phase === 'play' || phase === 'lobby')) {
      const q = player.pos, s = GM.shieldInfo();
      N.send({ t: 'ps', s: [r2(q.x), r2(q.y), r2(q.z), r2(player.vel.x + player.knock.x), r2(player.vel.z + player.knock.z), r2(player.yaw), r2(view.yaw), r2(view.pitch), player.guardHeld ? 1 : 0, s.bash ? 1 : 0, player.dead ? 1 : 0, s.broken ? 1 : 0, s.n, SB.Abil.drawMul(), r2(s.r), phase === 'lobby' ? 1 : 0] }, true);
    }
    if (MP.sim) {
      const l = archers.filter((a) => a.alive && !a.off && ((a.pursuer && a.spawned) || a.ctl)).map((a) => [a.id, r2(a.x), r2(a.y), r2(a.z), r2(a.root.rotation.y), a.ctl ? r2(view.pitch) : 0, a.ctl ? 1 : 0, a.aimP ? r2(a.aimP.x) : 0, a.aimP ? r2(a.aimP.z) : 0]);
      if (l.length) N.send({ t: 'en', l }, true);
    }
  }

  // ================= 知らせを受け取る =================
  const find = (id) => archers.find((a) => a.id === id && !a.off);
  N.onMessage = function (f, m) {
    const fromHost = f === 'p0', fromSim = f === simId, play = phase === 'play';
    switch (m.t) {
      case 'set': if (fromHost && phase !== 'place' && phase !== 'play') { readSet(m.s); render(); } return;
      case 'start': if (fromHost && SB.booted && Array.isArray(m.ids) && m.ids.includes(N.myId)) begin({ s: m.s, ids: m.ids.map(String) }); return;
      case 'end': if (fromHost && (play || phase === 'place')) showEnd(m); return;
      case 'goal': if (play && f !== S.keeper || (play && S.mode === 'coop')) finish({ win: 'attack', who: f }); return;
      case 'placed': if (S.mode === 'vs' && f === S.keeper && phase === 'place') startRaid(m.l); return;
      case 'look': { const r = remotes.find((x) => x.id === f); looks[f] = LK.unpack(m.l, f); if (r) GM.setRemoteLook(r, looks[f]); return; }
      case 'ps': {
        const r = remotes.find((x) => x.id === f); if (!r || !vec(m.s, 16) || !(m.s[15] ? phase === 'lobby' : play)) return;
        const was = r.dead; GM.setRemote(r, m.s);
        if (r.dead && !was) { if (player.ghost) { kills++; } }
        return;
      }
      case 'hit': { const r = remotes.find((x) => x.id === f); if (r && play) GM.remoteHit(r, num(m.n), String(m.r), vec(m.p, 3) && m.p, vec(m.v, 3) && m.v); return; }
      case 'kill': {
        const a = find(m.a); if (!a || !play || !a.alive) return;
        const mine = a.ctl; if (mine) leaveBody();
        GM.killArcher(a, { x: vec(m.d, 2) ? m.d[0] : 0, z: vec(m.d, 2) ? m.d[1] : 1 });
        return;
      }
    }
    if (!fromSim || MP.sim || !play) return;
    if (m.t === 'sh') {
      if (!vec(m.p, 3) || !vec(m.v, 3)) return;
      const a = m.a ? find(m.a) : null; if (m.a && !a) return;
      if (!['arrow', 'bolt', 'rock', 'cat', 'log', 'boulder'].includes(m.k) || (!a && m.k !== 'log' && m.k !== 'boulder')) return;
      if (a) { a.state = 'idle'; a.pull = 0; a.drawT = 0; }
      GM.showShot(a, m.k, new V3(m.p[0], m.p[1], m.p[2]), new V3(m.v[0], m.v[1], m.v[2]), { ni: num(m.n), T: num(m.T, 2.6), to: vec(m.to, 2) ? m.to : null, maxZ: num(m.z, 6) });
    } else if (m.t === 'ad') {
      const a = find(m.a); if (!a || !a.alive) return;
      a.state = 'draw'; a.drawT = 0; a.need = num(m.d, 1); a.tgt = m.g === N.myId ? player : remotes.find((r) => r.id === m.g) || null;
    } else if (m.t === 'ax') { const a = find(m.a); if (a) { a.state = 'idle'; a.pull = 0; a.drawT = 0; } }
    else if (m.t === 'en' && Array.isArray(m.l)) for (const e of m.l) {
      const a = Array.isArray(e) && find(e[0]); if (!a || !a.alive || !vec(e.slice(1), 8)) continue;
      a.np = { x: e[1], y: e[2], z: e[3], ry: e[4] };
      if (a.pursuer && !a.spawned) { a.spawned = true; a.root.visible = true; a.x = e[1]; a.y = e[2]; a.z = e[3]; }
      a.manual = !!e[6];
      if (a.manual) {
        a.aimP = a.aimP || new V3();
        if (a.typeKey === 'ballista') { const c = Math.cos(e[5]); a.aimP.set(e[1] - Math.sin(e[4]) * c * 80, e[2] + 1.45 + Math.sin(e[5]) * 80, e[3] - Math.cos(e[4]) * c * 80); } else a.aimP.set(e[7], 0, e[8]);
      } else a.aimP = null;
    }
    else if (m.t === 'free') { const a = find(m.a); if (a) { a.manual = false; a.aimP = null; if (vec(m.p, 3)) a.np = { x: m.p[0], y: m.p[1], z: m.p[2], ry: 0 }; } }
  };

  // ================= 毎コマ =================
  MP.update = function (dt) {
    if (phase === 'place' && isKeeper() && left() <= 0) MP.placeDone();
    if (phase === 'play' && S.mode === 'vs' && left() <= 0) finish({ win: 'defend' });
    sendT -= dt; if (sendT <= 0) { sendT = 0.05; sendState(); }
    hudT -= dt; if (hudT <= 0) { hudT = 0.2; if (phase === 'lobby') lobbyHud(); else hud(); }
  };
  function hud() {
    const t = Math.ceil(left()), txt = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    $('mp-timer').textContent = S.mode === 'vs' ? (phase === 'place' ? '配置の残り ' : '残り ') + txt : ''; $('mp-timer').classList.toggle('hot', S.mode === 'vs' && t <= 30);
    if (MP.waiting) $('wait-time').textContent = `残り ${txt}（早く終われば、すぐ始まります）`;
    const box = $('mp-team'); box.innerHTML = '';
    if (phase === 'play') for (const r of remotes) {
      const d = document.createElement('div'); d.style.setProperty('--c', r.css); d.textContent = r.name;
      const s = document.createElement('small'); s.textContent = !r.seen ? '…' : r.dead ? '倒れた' : `城まで ${Math.max(0, Math.round(r.pos.z - world.house.doorZ))} m`; d.appendChild(s); box.appendChild(d);
    }
    if (player.ghost) refreshKeeper();
  }

  // ================= 対戦: 敵を置く人 =================
  const cam = new V3(0, 14, 14), eye = new V3(), dir = new V3(), _a = new V3(), _b = new V3(), DOWN = new V3(0, -1, 0);
  const ray = new THREE.Raycaster();
  let mode = 'free', body = null, pick = 0, tower = 0, placedN = 0, spot = null, aimed = null, mouseDown = false;
  const spent = () => archers.reduce((s, a) => s + (a.placed ? COST[a.type] + (a.tw ? TOWER_COST : 0) : 0), 0);
  const budget = () => budgetFor(Math.max(1, order.length - 1));
  const surf = () => world.camBlockers.concat(world.plats);

  // 置く場所の印
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const mark = new THREE.Group(); mark.visible = false; G.scene.add(mark);
  { const g = new THREE.RingGeometry(0.55, 0.75, 28); g.rotateX(-Math.PI / 2); mark.add(new THREE.Mesh(g, ringMat)); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.8, 10, 1, true), ringMat.clone()); c.material.opacity = 0.25; c.position.y = 0.9; mark.add(c); mark.userData.body = c; }
  // 視線の先の面を探す
  function lookSpot() {
    ray.set(cam, dir); ray.far = 160;
    const h = ray.intersectObjects(surf(), false)[0];
    let gt = Infinity;
    for (let t = 0.5, prev = 0; t < 160; prev = t, t += 1) {
      _a.copy(cam).addScaledVector(dir, t);
      if (_a.y < world.groundY(_a.x, _a.z)) { let lo = prev, hi = t; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; _a.copy(cam).addScaledVector(dir, m); if (_a.y < world.groundY(_a.x, _a.z)) hi = m; else lo = m; } gt = hi; break; }
    }
    if (h && h.distance < gt) return { x: h.point.x, y: h.point.y + (h.object.userData.top || 0), z: h.point.z, ground: false, bad: h.object.userData.noPlace ? '屋根の上には置けない' : h.face.normal.y < 0.9 ? '壁には置けない' : '' };
    if (gt === Infinity) return null;
    _a.copy(cam).addScaledVector(dir, gt); return { x: _a.x, y: world.groundY(_a.x, _a.z), z: _a.z, ground: true, bad: '' };
  }
  const inBox = (x, y, z, m) => world.boxes.some((b) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m && y < b.y1 - 0.05 && y + 1.7 > b.y0);
  // その場所に置けるか（だめな理由を返す。置けるなら空）
  function why(s, type, tw) {
    if (!s) return '遠すぎる';
    if (s.bad) return s.bad;
    const t = TYPES[type];
    if (s.z > -12) return 'スタートの近くには置けない';
    if (s.z < -491 || Math.abs(s.x) > 45) return 'ステージの外';
    if (t.trap) { if (!s.ground || s.z > -226 || s.z < -301 || Math.abs(s.x) > 5) return '丸太と大岩は、坂道にだけ置ける'; }
    if (tw && t.siege) return '兵器は見張り台に乗らない';
    if (tw && !s.ground) return '見張り台は地面にだけ建てられる';
    if (inBox(s.x, s.y, s.z, t.siege || tw ? 1.2 : 0.3)) return '物と重なっている';
    for (const c of world.checkpoints) if (Math.hypot(c.x - s.x, c.z - s.z) < 7 && Math.abs(c.y - s.y) < 6) return 'チェックポイントに近すぎる';
    const y = s.y + (tw || 0);
    for (const a of archers) {
      if (!a.placed) continue;
      const need = t.siege || TYPES[a.type].siege ? 3.5 : 2.5;
      if (Math.hypot(a.x - s.x, a.y - y, a.z - s.z) < need) return 'ほかの敵に近すぎる';
      if (tw && a.tw && Math.hypot(a.x - s.x, a.z - s.z) < 6) return 'ほかの見張り台に近すぎる';
      if ((tw || a.tw) && Math.hypot(a.x - s.x, a.z - s.z) < 2.2) return '見張り台と重なっている';
    }
    if (spent() + COST[type] + (tw ? TOWER_COST : 0) > budget()) return 'ポイントが足りない';
    return '';
  }
  function put(e) {
    const a = GM.buildArcher({ id: e.id, type: e.type, x: e.x, z: e.z, y: e.tw ? null : e.y, tower: e.tw || 0, placed: true });
    a.root.rotation.y = Math.PI; return a; // 攻めてくる側を向いて待つ
  }
  MP.placeAt = function (type, s, tw) {
    const w = why(s, type, tw); if (w) { return w; }
    const a = put({ id: 'q' + ++placedN, type, x: r2(s.x), y: r3(s.y), z: r2(s.z), tw }); GM.AU.pickup(); refreshKeeper(); a.dot = dot(a); return '';
  };
  // 置いた敵の印（壁ごしでも見える小さな光）
  function dot(a) { const c = TYPES[a.type].ind, s = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glowTex(), color: new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255), transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false })); s.scale.setScalar(0.022); s.position.y = 2.3; s.renderOrder = 9; a.root.add(s); return s; }
  // 画面の真ん中にいちばん近い敵
  function aimAt(maxDeg) {
    let b = null, bd = Math.cos((maxDeg * Math.PI) / 180);
    for (const a of archers) { if (!a.placed || !a.alive || a === body) continue; for (const h of [0.1, 0.9, 1.7]) { _a.set(a.x - cam.x, a.y + h - cam.y, a.z - cam.z).normalize(); const d = _a.dot(dir); if (d > bd) { bd = d; b = a; } } } // 足もと・胴・頭のどこを見ても選べる
    return b;
  }
  MP.placeDone = function () {
    if (phase !== 'place' || !isKeeper()) return;
    const l = archers.filter((a) => a.placed).map((a) => [a.id, a.type, a.x, a.tw ? 0 : r3(a.y), a.z, a.tw ? r2(a.y - world.groundY(a.x, a.z)) : 0]);
    N.send({ t: 'placed', l }); startRaid(null);
  };
  function startRaid(l) {
    if (Array.isArray(l)) for (const e of l.slice(0, 80)) {
      if (!Array.isArray(e) || !COST[e[1]] || !vec(e.slice(2), 4)) continue;
      put({ id: String(e[0]).slice(0, 8), type: e[1], x: e[2], y: e[3], z: e[4], tw: Math.max(0, Math.min(6, e[5])) });
    }
    MP.waiting = false; mark.visible = false; setPhase('play', S.limit); GM.stats.time = 0;
    if (isKeeper()) { if (!document.pointerLockElement) $('pause-title').textContent = '攻略が始まりました'; refreshKeeper(); } else enterView('攻略、開始！');
  }

  // ---- 憑依 ----
  const raiders = () => remotes.filter((r) => r.seen && !r.dead);
  const closest = (a) => raiders().sort((p, q) => GM.dist3(a, p) - GM.dist3(a, q))[0] || null;
  const showBody = (a, on) => { if (a.person.ch && !TYPES[a.typeKey].siege) a.person.ch.meshes.forEach((m) => { m.visible = on; }); if (a.dot) a.dot.visible = on; };
  function enterBody(a) {
    if (!a || !a.alive || phase !== 'play') return false;
    leaveBody(); body = a; mode = 'body'; mouseDown = false;
    if (a.state !== 'idle') { a.state = 'idle'; MP.tellDraw(a); }
    a.pull = 0; a.drawT = 0; a.burstLeft = 0; a.ctl = a.manual = true; a.timer = Math.min(Math.max(a.timer, 0.3), 1.5); a.tgt = null; a.aimP = new V3(a.x, a.y, a.z + 20);
    const r = closest(a);
    if (r) { const dx = r.pos.x - a.x, dz = r.pos.z - a.z; view.yaw = Math.atan2(-dx, -dz); view.pitch = Math.atan2(r.pos.y + 1.2 - a.y - 1.6, Math.hypot(dx, dz)); } else { view.yaw = a.root.rotation.y; view.pitch = 0; }
    showBody(a, false); refreshKeeper(); return true;
  }
  function leaveBody() {
    const a = body; body = null; mode = 'free'; if (!a) return;
    a.ctl = a.manual = false; a.aimP = null; a.state = 'idle'; a.pull = 0; a.drawT = 0; a.burstLeft = 0; a.timer = 1; a.tgt = null; showBody(a, true); if (a.dot) a.dot.visible = true;
    a.np = { x: a.x, y: a.y, z: a.z, ry: 0 }; // 動いた先に当たり判定も置く
    if (N.role) { MP.tellDraw(a); N.send({ t: 'free', a: a.id, p: [r2(a.x), r2(a.y), r2(a.z)] }); }
    cam.set(a.x, a.y + 6, a.z - 5); view.pitch = -0.35;
  }
  // 次・前の敵へ（スタートに近い順）。near なら、いちばん進んでいる人に近い敵へ
  function hop(step, near) {
    const l = archers.filter((a) => a.placed && a.alive).sort((a, b) => b.z - a.z); if (!l.length) return;
    if (near) { const f = raiders().sort((a, b) => a.pos.z - b.pos.z)[0]; if (!f) return; enterBody(l.filter((a) => a !== body && a.z < f.pos.z + 3).sort((a, b) => GM.dist3(a, f) - GM.dist3(b, f))[0]); return; }
    const i = body ? l.indexOf(body) : step > 0 ? -1 : 0; enterBody(l[(i + step + l.length) % l.length]);
  }
  // 足もとの高さ（段差が大きい所・屋根のふちの外へは動けない）
  function floorAt(x, z, y) {
    _a.set(x, y + 0.9, z); ray.set(_a, DOWN); ray.far = 1.7; const h = ray.intersectObjects(surf(), false)[0];
    if (h && !h.object.userData.noPlace) return h.point.y + (h.object.userData.top || 0);
    const gy = world.groundY(x, z); return Math.abs(gy - y) < 0.7 ? gy : null;
  }
  // 憑依している敵の 1 コマ（game.js の updateArchers から呼ばれる）
  MP.drive = function (a, dt) {
    const meta = TYPES[a.typeKey], T = GM.typeOf(a);
    a.root.rotation.y = view.yaw; a._spd = 0; a.timer = Math.max(0, a.timer - dt); GM.viewDir(dir);
    if (!meta.siege) {
      G.fwd(view.yaw, _a); G.rightOf(view.yaw, _b); let mx = 0, mz = 0;
      if (keys.KeyW || keys.ArrowUp) { mx += _a.x; mz += _a.z; } if (keys.KeyS || keys.ArrowDown) { mx -= _a.x; mz -= _a.z; }
      if (keys.KeyD || keys.ArrowRight) { mx += _b.x; mz += _b.z; } if (keys.KeyA || keys.ArrowLeft) { mx -= _b.x; mz -= _b.z; }
      const L = Math.hypot(mx, mz);
      if (L > 0.01) {
        const st = 2.8 * dt; let x = a.x + (mx / L) * st, z = a.z + (mz / L) * st; const hx = x - a.home.x, hz = z - a.home.z, hd = Math.hypot(hx, hz);
        if (hd > ROAM) { x = a.home.x + (hx / hd) * ROAM; z = a.home.z + (hz / hd) * ROAM; }
        const fy = floorAt(x, z, a.y); ray.set(_a.set(a.x, a.y + 0.8, a.z), _b.set(mx / L, 0, mz / L)); ray.far = 0.45;
        if (fy != null && !inBox(x, fy, z, 0.3) && !ray.intersectObjects(world.camBlockers, false).length) { a.x = x; a.z = z; a.y = fy; a._spd = 2.8; a.root.position.set(x, fy, z); }
      }
    }
    // ねらっている場所（バリスタの赤い線・カタパルトの赤い輪の予告に使う）
    if (meta.weapon === 'lob') {
      let t = 1; eyeOf(a, eye); for (; t < 95; t += 0.5) { _a.copy(eye).addScaledVector(dir, t); if (_a.y < world.groundY(_a.x, _a.z)) break; }
      const dx = _a.x - a.x, dz = _a.z - a.z, d = Math.hypot(dx, dz) || 1, k = Math.max(8, Math.min(95, d)) / d, c = world.corridor(a.z + dz * k);
      a.aimP.set(Math.max(c[0], Math.min(c[1], a.x + dx * k)), 0, a.z + dz * k);
    } else a.aimP.set(a.x, a.y + 1.45, a.z).addScaledVector(dir, 80);
    if (a.state === 'burst') { if (a.timer <= 0) { loose(a, meta, T, a.power); if (--a.burstLeft > 0) a.timer = meta.burstGap; else rest(a, T); } return; }
    if (a.state === 'idle') {
      if (mouseDown && a.timer <= 0) { const r = closest(a); a.state = 'draw'; a.drawT = 0; a.need = T.draw * (meta.siege ? 1 : 1.3) * (r ? r.drawMul : 1); MP.tellDraw(a); }
    } else if (a.state === 'draw') {
      a.drawT += dt; a.pull = Math.min(1, a.drawT / a.need);
      if (!mouseDown) {
        if (a.pull < (meta.siege ? 1 : 0.35)) { a.state = 'idle'; a.pull = 0; MP.tellDraw(a); }
        else { a.power = a.pull; loose(a, meta, T, a.power); if (meta.burst) { a.burstLeft = meta.burst - 1; a.state = 'burst'; a.timer = meta.burstGap; } else rest(a, T); }
      }
    }
  };
  function rest(a, T) { a.state = 'idle'; a.pull = 0; a.drawT = 0; a.timer = a.cool = T.interval * 0.75; }
  // 視線の向きへ放つ。長く引くほど速い（自動のときの 0.55〜1.1 倍）
  function loose(a, meta, T, pw) {
    if (meta.weapon === 'roll') return GM.rollTrap(a, meta);
    if (meta.weapon === 'lob') return GM.lob(a, GM.catapultTarget(a, T.speed, new V3()), T.speed);
    GM.viewDir(dir); const bolt = meta.weapon === 'bolt', rock = meta.weapon === 'rock', sp = T.speed * (bolt ? 1 : 0.55 + 0.55 * pw), d = dir.clone(), w = 0.006 * (meta.spreadMul || 1);
    d.x += G.rnd(w); d.y += G.rnd(w); d.z += G.rnd(w); d.normalize();
    const from = new V3(a.x, a.y + (bolt ? 1.45 : 1.5), a.z).addScaledVector(d, bolt ? 2 : 0.9);
    return GM.launch(a, bolt ? 'bolt' : rock ? 'rock' : 'arrow', from, d.multiplyScalar(sp));
  }
  function eyeOf(a, out) { const s = TYPES[a.typeKey].siege; out.set(a.x, a.y + (s ? 2.7 : 1.62), a.z); if (s) out.addScaledVector(G.fwd(view.yaw, _b), -2.2); return out; }

  MP.camera = function (dt, camera) {
    GM.viewDir(dir);
    if (mode === 'body' && body) { eyeOf(body, eye); camera.position.copy(eye); }
    else {
      const v = (keys.ShiftLeft || keys.ShiftRight ? 40 : 14) * Math.min(0.1, dt); G.fwd(view.yaw, _a); G.rightOf(view.yaw, _b);
      if (keys.KeyW || keys.ArrowUp) cam.addScaledVector(_a, v); if (keys.KeyS || keys.ArrowDown) cam.addScaledVector(_a, -v);
      if (keys.KeyD || keys.ArrowRight) cam.addScaledVector(_b, v); if (keys.KeyA || keys.ArrowLeft) cam.addScaledVector(_b, -v);
      if (keys.Space) cam.y += v; if (keys.KeyC) cam.y -= v;
      cam.x = Math.max(-60, Math.min(60, cam.x)); cam.z = Math.max(-520, Math.min(24, cam.z)); cam.y = Math.max(world.groundY(cam.x, cam.z) + 1, Math.min(75, cam.y));
      camera.position.copy(cam);
      aimed = aimAt(phase === 'place' ? 2.5 : 5);
    }
    camera.lookAt(_a.copy(camera.position).add(dir));
    player.pos.copy(camera.position); player.pos.y = world.groundY(player.pos.x, player.pos.z); // 影・音・距離の中心
    if (phase === 'place') {
      spot = lookSpot(); const type = ORDER[pick], tw = TOWERS[tower], w = why(spot, type, tw);
      mark.visible = !!spot; if (spot) mark.position.set(spot.x, spot.y + 0.05 + tw, spot.z);
      for (const m of [ringMat, mark.userData.body.material]) m.color.setHex(w ? 0xff5540 : 0x66ff88);
      $('k-msg').textContent = aimed ? `${TYPES[aimed.type].label}（右クリックで取りのぞく）` : w;
    } else $('k-msg').textContent = body ? '' : aimed ? `クリックで「${TYPES[aimed.type].label}」に憑依` : '';
    $('k-gauge').style.width = body ? (body.state === 'draw' || body.state === 'burst' ? body.pull * 100 : 0) + '%' : '0';
    $('k-gauge').parentNode.hidden = !body; $('k-gauge').parentNode.classList.toggle('wait', !!body && body.state === 'idle' && body.timer > 0);
  };
  MP.mouse = function (b, down) {
    if (b === 0) mouseDown = down && mode === 'body';
    if (!down) return;
    if (phase === 'place') { if (b === 0) MP.placeAt(ORDER[pick], spot, TOWERS[tower]); else if (b === 2 && aimed) { GM.removeArcher(aimed); aimed = null; refreshKeeper(); } }
    else if (phase === 'play') { if (b === 0 && !body && aimed) { enterBody(aimed); mouseDown = false; } else if (b === 2) leaveBody(), refreshKeeper(); }
  };
  MP.key = function (c) {
    if (phase === 'place') {
      const m = /^(?:Digit|Numpad)(\d)$/.exec(c); if (m) { const i = (+m[1] + 9) % 10; if (i < ORDER.length) pick = i; }
      if (c === 'KeyT') tower = (tower + 1) % TOWERS.length;
      if (c === 'Enter') { MP.placeDone(); return; }
      refreshKeeper();
    } else if (phase === 'play') { if (c === 'KeyE') hop(1); else if (c === 'KeyQ') hop(-1); else if (c === 'KeyR') hop(0, true); }
  };
  MP.wheel = function (s) { if (phase === 'place') { pick = (pick + s + ORDER.length) % ORDER.length; refreshKeeper(); } else if (phase === 'play') hop(s > 0 ? 1 : -1); };
  function buildPalette() {
    const box = $('k-pal'); box.innerHTML = '';
    ORDER.forEach((k, i) => { const d = document.createElement('div'); d.innerHTML = `<b>${(i + 1) % 10}</b><i style="background:rgb(${TYPES[k].ind.join(',')})"></i><span>${TYPES[k].label.replace(/（.*）/, '')}</span><em>${COST[k]}</em>`; box.appendChild(d); });
  }
  function refreshKeeper() {
    if (!player.ghost) return;
    const place = phase === 'place', all = archers.filter((a) => a.placed), siege = body && TYPES[body.typeKey].siege;
    $('k-pal').hidden = !place; [...$('k-pal').children].forEach((d, i) => d.classList.toggle('on', i === pick));
    $('k-top').textContent = place ? `ポイント のこり ${budget() - spent()} / ${budget()}　置いた敵 ${all.length}　見張り台: ${tower ? `高さ ${TOWERS[tower]}m（+${TOWER_COST}）` : 'なし'}` : body ? `憑依中: ${TYPES[body.typeKey].label}` : `のこりの敵 ${all.filter((a) => a.alive).length} / ${all.length}`;
    $('k-help').textContent = place ? 'WASD 移動・Space / C 上下・Shift 速く　｜　1〜0 / ホイール 種類・T 見張り台・左クリック 置く・右クリック 取りのぞく　｜　Enter 配置を終える'
      : body ? `${siege ? '左クリック長押し → 離して撃つ（最後まで引く）' : `WASD 移動（${ROAM}m まで）・左クリック長押し → 離して撃つ（長いほど速い）`}　｜　E / Q 次・前の敵・R 先頭の人の近くの敵・右クリック 空へ戻る`
        : 'WASD 移動・Space / C 上下・Shift 速く　｜　敵をクリック 憑依・E / Q 次・前の敵・R 先頭の人の近くの敵';
  }

  MP.ready = () => { $('mp-btn').disabled = false; };
  // 確かめるための入口（tests/run-mp.js から使う）
  MP.test = {
    looks, look: () => myLook, openLook, near: () => near && near.id,
    info: () => ({ phase, on: MP.on, sim: MP.sim, simId, me: N.myId, mode, left: left(), body: body && { id: body.id, x: body.x, y: body.y, z: body.z, home: body.home, state: body.state, pull: body.pull }, spent: spent(), budget: order.length ? budget() : 0, waiting: !!MP.waiting }),
    possess: (id) => enterBody(find(id)), free: leaveBody, hop, why, lookSpot: () => { GM.viewDir(dir); return lookSpot(); }, cam: (x, y, z, yaw, pitch) => { cam.set(x, y, z); view.yaw = yaw; view.pitch = pitch; }, hold: (on) => { mouseDown = on; }, setLimit: (s) => { limit = s; t0 = now(); }, settings: (o) => { Object.assign(S, o); share(); },
  };
  if (SB.booted) MP.ready();
})();
