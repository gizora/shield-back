// 効果音: Web Audio で波形を計算して鳴らす（音のファイルは使わない）
// pan は -1（左）〜 1（右）、vol は 0〜1
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const A = (SB.Audio = { on: true });
  let ctx = null, master = null, noiseBuf = null;

  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.7;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  };

  function out(pan, vol) {
    const g = ctx.createGain(); g.gain.value = vol;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0));
      g.connect(p); p.connect(master);
    } else g.connect(master);
    return g;
  }
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function noise(dest, t, dur, type, freq, q, peak, a) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = 0.6 + Math.random() * 0.8;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
    const g = ctx.createGain(); env(g, t, a || 0.002, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return f;
  }
  function tone(dest, t, type, f0, f1, dur, peak, a) {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); env(g, t, a || 0.003, peak, dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }
  const ok = () => A.on && ctx && ctx.state === 'running';

  // 弓の弦が鳴る音
  A.twang = function (pan, vol, pitch) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol), p = pitch || 1;
    tone(o, t, 'sawtooth', 210 * p, 120 * p, 0.22 / Math.sqrt(p), 0.25);
    tone(o, t, 'triangle', 420 * p, 300 * p, 0.12, 0.15);
    noise(o, t, 0.05, 'bandpass', 2500, 2, 0.3);
  };
  // 矢が近くを通る風切り音
  A.whoosh = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    const f = noise(o, t, 0.28, 'bandpass', 900, 3, 0.6, 0.06);
    f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.3);
  };
  // 矢が盾に刺さる（木に刺さる鈍い音）
  A.thunk = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'sine', 180, 70, 0.16, 0.9);
    tone(o, t, 'triangle', 420, 160, 0.06, 0.4);
    noise(o, t, 0.06, 'lowpass', 2200, 0.7, 0.7);
  };
  // 矢が斜めに当たってはじかれる（かすれた音）
  A.glance = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'triangle', 900, 500, 0.08, 0.3);
    noise(o, t, 0.1, 'highpass', 2500, 0.7, 0.35);
  };
  // はじき（金属の高い音）
  A.clang = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    [1, 2.76, 5.4, 8.9].forEach((m, i) => tone(o, t, 'sine', 820 * m, 820 * m * 0.995, 0.5 / (1 + i * 0.6), 0.32 / (1 + i)));
    tone(o, t, 'square', 160, 90, 0.06, 0.25);
    noise(o, t, 0.12, 'highpass', 3500, 0.8, 0.5);
  };
  // 地面に刺さる
  A.thud = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'sine', 120, 60, 0.1, 0.5);
    noise(o, t, 0.08, 'lowpass', 900, 0.7, 0.4);
  };
  // 盾にひびが入る
  A.crack = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    for (let i = 0; i < 3; i++) noise(o, t + i * 0.018, 0.03, 'bandpass', 1500 + Math.random() * 1500, 4, 0.5);
  };
  // 盾が壊れる
  A.shatter = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'sine', 140, 45, 0.35, 0.9);
    noise(o, t, 0.4, 'lowpass', 1800, 0.6, 0.9);
    for (let i = 0; i < 7; i++) noise(o, t + 0.02 + i * 0.035, 0.05, 'bandpass', 900 + Math.random() * 2500, 3, 0.5);
  };
  // 体に当たって倒れる
  A.hurt = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'sine', 110, 40, 0.5, 0.9);
    noise(o, t, 0.12, 'lowpass', 700, 0.7, 0.6);
    tone(o, t + 0.05, 'triangle', 330, 110, 0.6, 0.18);
  };
  // 新しい盾を受け取る
  A.pickup = function () {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.6);
    [523, 659, 784].forEach((f, i) => tone(o, t + i * 0.07, 'triangle', f, f, 0.3, 0.3));
  };
// 石を投げる・石が当たる
  A.throwRock = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    const f = noise(o, t, 0.25, 'bandpass', 500, 2, 0.5, 0.05); f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.25);
  };
  A.rockHit = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'sine', 95, 40, 0.3, 1); noise(o, t, 0.15, 'lowpass', 1200, 0.8, 0.8);
    tone(o, t, 'triangle', 260, 120, 0.1, 0.4);
  };
  // 丸太が転がり始める（ゴロゴロ）
  A.rumble = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    for (let i = 0; i < 6; i++) noise(o, t + i * 0.12, 0.16, 'lowpass', 180 + Math.random() * 80, 1, 0.7);
    tone(o, t, 'sine', 55, 45, 0.8, 0.5, 0.1);
  };
  // 盾の打ち
  A.bash = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'square', 140, 70, 0.12, 0.35); noise(o, t, 0.12, 'bandpass', 700, 1.5, 0.7);
  };
  // 回避ステップ
  A.dodge = function () {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.5);
    const f = noise(o, t, 0.2, 'bandpass', 1200, 2, 0.7, 0.02); f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(600, t + 0.2);
  };
  // 集中（時間がゆっくり）
  A.focus = function (on) {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.6);
    if (on) { tone(o, t, 'sine', 600, 150, 0.6, 0.35); tone(o, t, 'triangle', 300, 75, 0.7, 0.25); }
    else { tone(o, t, 'sine', 150, 600, 0.3, 0.25); }
  };
  // お守りが身代わりになる
  A.amulet = function () {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.8);
    [988, 1319, 1568].forEach((f, i) => tone(o, t + i * 0.05, 'sine', f, f, 0.5, 0.3));
    noise(o, t, 0.2, 'highpass', 4000, 0.7, 0.4);
  };
  // 射手が倒れる
  A.archerDown = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    tone(o, t, 'triangle', 220, 90, 0.35, 0.5); noise(o, t + 0.25, 0.15, 'lowpass', 600, 0.7, 0.5);
  };
  // 火が燃える（パチパチ）
  A.burn = function (pan, vol) {
    if (!ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    for (let i = 0; i < 5; i++) noise(o, t + Math.random() * 0.3, 0.02, 'highpass', 2500, 1, 0.5);
    noise(o, t, 0.4, 'lowpass', 600, 0.7, 0.25, 0.1);
  };
  // チェックポイント・能力を選んだ
  A.checkpoint = function () {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.6);
    [659, 784, 988].forEach((f, i) => tone(o, t + i * 0.09, 'triangle', f, f, 0.4, 0.28));
  };
  A.ability = function () {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.7);
    [523, 659, 784, 1047].forEach((f, i) => tone(o, t + i * 0.06, 'triangle', f, f, 0.45, 0.3));
  };
  // 城に着いた
  A.clear = function () {
    if (!ok()) return; const t = ctx.currentTime, o = out(0, 0.8);
    [[523, 0], [659, 0.15], [784, 0.3], [1047, 0.5], [784, 0.75], [1047, 0.9]].forEach(([f, d]) => { tone(o, t + d, 'triangle', f, f, 0.5, 0.32); tone(o, t + d, 'sine', f / 2, f / 2, 0.5, 0.15); });
  };
})();
