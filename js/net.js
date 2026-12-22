// 友達と遊ぶための通信: WebRTC でブラウザどうしを直接つなぐ（ゲーム用のサーバーは使わない・無料）
// ・部屋を作ると「ほのお-1234」のような合言葉が出る → 友達が入力するとつながる
// ・最初の顔合わせだけ、無料の PeerJS 公開サーバー（0.peerjs.com）に手伝ってもらう。名前とゲームのデータは直接やりとりする
// ・3 人以上のときは、部屋を作った人（p0）が全員の通信を中継する。参加者は p1〜p3
// マギア・ラボの js/net.js の合言葉の部分を、この作品用に作り直したもの
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const PROTO = 1; // やりとりの形や決まりが変わったら上げる（版がちがう人とは、同じ合言葉でも別の部屋になる）
  const ID_PREFIX = 'shield-back-' + PROTO + '-';
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
  const MAX_PLAYERS = 4, MAX_MSG = 64 * 1024, TIMEOUT_MS = 12000;
  const N = (SB.Net = {
    role: null, myId: null, myName: '', hostName: '', peers: new Map(), pending: new Map(), roster: [], MAX_PLAYERS,
    onMessage() {}, onJoin() {}, onLeave() {}, onRoster() {}, onClosed() {}, onRoomError() {},
    roomCode: '', rtc: null, locked: false, joinWaiter: null, roomTimeoutMs: 12000, joinTimeoutMs: 20000,
  });
  const roomKeys = new Map(); // 相手の PeerJS の ID → p1〜p3
  const cleanName = (N.cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || '名無しの騎士');

  // ---- 合言葉 ----
  const WORDS = ['ほのお', 'こおり', 'かみなり', 'ほし', 'つき', 'たいよう', 'かぜ', 'みず', 'もり', 'やま', 'うみ', 'そら', 'にじ', 'ゆき', 'あめ', 'くも',
    'はな', 'いし', 'ひかり', 'りゅう', 'ねこ', 'とり', 'くじら', 'きのこ', 'りんご', 'みかん', 'さくら', 'もみじ', 'たて', 'ゆみや', 'きし', 'おしろ'];
  const norm = (s) => String(s || '').normalize('NFKC').replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s\-ー_・.,、。「」]/g, '').toLowerCase();
  function fnv(str, seed) { let h = seed >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); }
  // 入力された合言葉 → 部屋。つなぎ役のサーバーには合言葉そのものは送らず、計算した記号の列だけを使う
  N.roomFromText = function (s) {
    const shown = String(s || '').normalize('NFKC').replace(/[\u0000-\u001f<>]/g, '').trim(), n = norm(shown), len = Array.from(n).length;
    if (len < 2 || len > 24) return null;
    return { code: shown, id: ID_PREFIX + fnv(n, 2166136261) + fnv(n, 3735928559) };
  };
  const newRoom = () => N.roomFromText(WORDS[Math.floor(Math.random() * WORDS.length)] + '-' + String(Math.floor(Math.random() * 10000)).padStart(4, '0'));
  const peerOpts = () => ({ debug: 0, config: { iceServers: ICE } });
  const supported = () => typeof RTCPeerConnection === 'function' && typeof window.Peer === 'function';
  const NAT_MSG = 'つながりませんでした。回線の組み合わせによっては直接つながらないことがあります（会社・学校の回線や、一部のテザリングなど）。別の回線で試してください。';
  function rtcError(type) {
    if (type === 'peer-unavailable') return 'その合言葉の部屋が見つかりません。合言葉が合っているか、部屋を作った人が部屋を開いたままかを確かめてください。';
    if (type === 'browser-incompatible') return 'このブラウザでは使えません。Edge や Chrome の最新版で開いてください。';
    return 'つなぎ役のサーバーに届きませんでした。インターネットにつながっているか確かめてください。';
  }
  function killRtc() { if (N.rtc) { try { N.rtc.destroy(); } catch (e) { /* 片付け済み */ } } N.rtc = null; N.roomCode = ''; }
  function reset() {
    killRtc(); roomKeys.clear(); N.joinWaiter = null;
    const all = [...N.peers.values(), ...N.pending.values()];
    N.peers.clear(); N.pending.clear();
    N.role = null; N.myId = null; N.roster = []; N.hostName = ''; N.locked = false;
    all.forEach((p) => p.close());
  }

  // ---- つなぐ ----
  function makePeer(pid) {
    const peer = { pid, conns: [], ev: null, st: null, name: '…', open: false, lastSeen: performance.now() };
    peer.close = () => peer.conns.forEach((c) => { try { c.close(); } catch (e) { /* 閉じ済み */ } });
    return peer;
  }
  function attach(peer, conn) {
    peer.conns.push(conn);
    const label = conn.label === 'st' ? 'st' : 'ev';
    const ready = () => {
      const ch = conn.dataChannel; if (!ch) return;
      peer[label] = ch;
      ch.addEventListener('message', (e) => receive(peer, e.data, label === 'st'));
      // 頻繁な情報用（st）が切れても、確実に届く方（ev）で送り続ける
      ch.addEventListener('close', () => { if (label === 'st') { if (peer.st === ch) peer.st = null; } else drop(peer.pid, 'closed', peer); });
      if (label === 'ev') opened(peer);
    };
    if (conn.open) ready(); else conn.on('open', ready);
    conn.on('close', () => { if (label === 'ev') drop(peer.pid, 'closed', peer); });
    conn.on('error', () => { /* 閉じたときの処理にまかせる */ });
  }
  function opened(peer) {
    if (peer.open) return;
    peer.open = true; peer.lastSeen = performance.now();
    N.pending.delete(peer.pid); N.peers.set(peer.pid, peer);
    if (N.role === 'guest') rawSend(peer, { t: 'hello', name: N.myName });
    else rawSend(peer, { t: 'welcome', id: peer.pid, h: N.myName });
  }
  function nextPid() { for (let i = 1; i < MAX_PLAYERS; i++) { const id = 'p' + i; if (!N.peers.has(id) && !N.pending.has(id)) return id; } return null; }
  // 部屋を作る（合言葉が返る）。custom: 自分で決めた合言葉（省略すると自動）
  N.host = function (name, custom) {
    reset();
    if (!supported()) return Promise.reject(new Error(rtcError('browser-incompatible')));
    let fixed = null;
    if (custom != null && String(custom).trim()) { fixed = N.roomFromText(custom); if (!fixed) return Promise.reject(new Error('合言葉は 2〜24 文字にしてください。')); }
    N.role = 'host'; N.myId = 'p0'; N.myName = cleanName(name);
    return new Promise((resolve, reject) => {
      let tries = 0, done = false;
      const fail = (m) => { if (done) return; done = true; reset(); reject(new Error(m)); };
      const attempt = () => {
        const room = fixed || newRoom(), rtc = new window.Peer(room.id, peerOpts());
        N.rtc = rtc;
        const timer = setTimeout(() => { if (N.rtc === rtc) fail(rtcError('network')); }, N.roomTimeoutMs);
        rtc.on('open', () => { if (done || N.rtc !== rtc) return; done = true; clearTimeout(timer); N.roomCode = room.code; publishRoster(); resolve(room.code); });
        rtc.on('error', (e) => {
          if (N.rtc !== rtc) return;
          if (done) { if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) N.onRoomError(rtcError(e.type)); return; }
          clearTimeout(timer);
          if (e.type === 'unavailable-id' && fixed) return fail(`合言葉「${fixed.code}」は、いまほかの部屋で使われています。別の合言葉にしてください。`);
          if (e.type === 'unavailable-id' && tries++ < 6) { try { rtc.destroy(); } catch (x) { /* */ } attempt(); return; }
          fail(rtcError(e.type));
        });
        // つなぎ役のサーバーとの接続が切れたら、同じ合言葉でつなぎ直す（つながっている友達とはそのまま続く）
        rtc.on('disconnected', () => { setTimeout(() => { try { if (N.rtc === rtc && rtc.disconnected && !rtc.destroyed) rtc.reconnect(); } catch (x) { /* */ } }, 2000); });
        rtc.on('connection', (conn) => { if (N.rtc === rtc && N.role === 'host') onConn(conn); else { try { conn.close(); } catch (x) { /* */ } } });
      };
      attempt();
    });
  };
  function onConn(conn) {
    let pid = roomKeys.get(conn.peer), peer = pid ? N.peers.get(pid) || N.pending.get(pid) : null;
    if (!peer) {
      pid = N.locked ? null : nextPid();
      if (!pid) {
        const why = N.locked ? 'busy' : 'full';
        conn.on('open', () => { try { conn.dataChannel.send(JSON.stringify({ t: 'deny', why })); } catch (e) { /* */ } setTimeout(() => { try { conn.close(); } catch (e) { /* */ } }, 500); });
        return;
      }
      peer = makePeer(pid); peer.key = conn.peer;
      roomKeys.set(conn.peer, pid); N.pending.set(pid, peer);
      setTimeout(() => { if (N.pending.get(pid) === peer) drop(pid, 'timeout', peer); }, 30000);
    }
    attach(peer, conn);
  }
  // 合言葉で部屋に入る（自分の番号が返る）
  N.join = function (name, code) {
    reset();
    const room = N.roomFromText(code);
    if (!room) return Promise.reject(new Error('合言葉を入れてください（2〜24 文字）。'));
    if (!supported()) return Promise.reject(new Error(rtcError('browser-incompatible')));
    N.role = 'guest'; N.myName = cleanName(name);
    return new Promise((resolve, reject) => {
      let done = false, asked = false;
      const rtc = new window.Peer(ID_PREFIX + 'g-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8), peerOpts());
      N.rtc = rtc;
      const fail = (m) => { if (done) return; done = true; clearTimeout(timer); reset(); reject(new Error(m)); };
      const timer = setTimeout(() => fail(asked ? NAT_MSG : rtcError('network')), N.joinTimeoutMs);
      N.joinWaiter = { ok() { if (done) return; done = true; clearTimeout(timer); N.joinWaiter = null; N.roomCode = room.code; resolve(N.myId); }, fail };
      rtc.on('error', (e) => { if (N.rtc === rtc) fail(rtcError(e.type)); });
      rtc.on('open', () => {
        if (done || N.rtc !== rtc || asked) return;
        asked = true;
        const peer = makePeer('p0'); N.pending.set('p0', peer);
        attach(peer, rtc.connect(room.id, { label: 'ev', serialization: 'raw', reliable: true }));
        attach(peer, rtc.connect(room.id, { label: 'st', serialization: 'raw', reliable: false }));
      });
    });
  };

  // ---- 送る・受け取る ----
  function rawSend(peer, msg, fast) {
    const ch = fast && peer.st && peer.st.readyState === 'open' ? peer.st : peer.ev;
    if (!ch || ch.readyState !== 'open') return;
    if (fast && ch.bufferedAmount > 65536) return; // 詰まっているときは、位置などの頻繁な情報をとばす
    try { ch.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch (e) { /* 切れた直後 */ }
  }
  // fast: 届かなくてもよい頻繁な情報（位置など）
  N.send = function (msg, fast) {
    if (!N.role) return;
    msg.f = N.myId;
    const s = JSON.stringify(msg);
    N.peers.forEach((p) => rawSend(p, s, fast));
  };
  const HOST_ONLY = ['roster', 'welcome', 'deny', 'set', 'start', 'end'];
  function receive(peer, data, fast) {
    peer.lastSeen = performance.now();
    if (typeof data !== 'string' || data.length > MAX_MSG) return;
    let msg; try { msg = JSON.parse(data); } catch (e) { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string' || msg.t === 'ping') return;
    if (N.role === 'host') {
      msg.f = peer.pid; // 送り主は、つながっている相手で決める（なりすまし防止）
      if (msg.t === 'hello') { peer.name = cleanName(msg.name); publishRoster(); N.onJoin(peer.pid, peer.name); return; }
      if (msg.t === 'bye') { drop(peer.pid, 'bye', peer); return; }
      if (HOST_ONLY.includes(msg.t)) return;
      const s = JSON.stringify(msg); N.peers.forEach((p) => { if (p !== peer) rawSend(p, s, fast); });
    } else {
      if (msg.t === 'roster') { N.roster = (Array.isArray(msg.list) ? msg.list : []).slice(0, MAX_PLAYERS).map((r) => ({ id: String(r.id).slice(0, 3), name: cleanName(r.name) })); N.onRoster(N.roster); return; }
      if (msg.t === 'welcome') { N.myId = String(msg.id).slice(0, 3); N.hostName = peer.name = cleanName(msg.h); if (N.joinWaiter) N.joinWaiter.ok(); return; }
      if (msg.t === 'deny') { if (N.joinWaiter) N.joinWaiter.fail(msg.why === 'busy' ? 'その部屋は遊んでいる最中です。終わってから入り直してください。' : `その部屋は満員です（${MAX_PLAYERS} 人まで）。`); return; }
      if (msg.t === 'bye') { if (msg.f === 'p0') drop('p0', 'bye', peer); return; }
      if (msg.f === N.myId) return;
    }
    N.onMessage(String(msg.f), msg);
  }
  function publishRoster() {
    N.roster = [{ id: 'p0', name: N.myName }].concat([...N.peers.values()].map((p) => ({ id: p.pid, name: p.name })));
    N.send({ t: 'roster', list: N.roster }); N.onRoster(N.roster);
  }
  function drop(pid, why, only) {
    const p = N.peers.get(pid) || N.pending.get(pid);
    if (!p || (only && p !== only)) return;
    const was = p.open; p.open = false;
    N.peers.delete(pid); N.pending.delete(pid); if (p.key) roomKeys.delete(p.key);
    p.close();
    if (N.role === 'host') { if (was) { publishRoster(); N.onLeave(pid, why); } }
    else if (N.role === 'guest') { if (N.joinWaiter) return; reset(); N.onClosed(why); }
  }
  // 応答のない相手を切る・つながっていることを知らせる
  setInterval(() => {
    const now = performance.now();
    N.peers.forEach((p, id) => { if (now - p.lastSeen > TIMEOUT_MS) drop(id, 'timeout', p); else rawSend(p, { t: 'ping' }); });
  }, 2000);
  N.leave = function () { if (N.role) { N.send({ t: 'bye' }); const r = N.role; N.role = null; setTimeout(() => { if (!N.role) reset(); }, 150); return r; } };
  addEventListener('pagehide', () => { if (N.role) N.send({ t: 'bye' }); });
})();
