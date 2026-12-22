// 能力: チェックポイントで 3 つから 1 つを選ぶ（新しい能力、または持っている能力の強化。どれも Lv3 まで）
// 倒れてやり直すときは、最後にもらった能力だけを失い、そのチェックポイントで選び直す
(function () {
  'use strict';
  const SB = (window.SB = window.SB || {});
  const pick = (arr, lv) => arr[Math.max(0, Math.min(arr.length - 1, lv - 1))];

  const DEFS = [
    // ---- 守りの強化 ----
    { id: 'bigShield', kind: '守り', name: '大盾', icon: '◯', desc: (l) => `盾が大きくなる（半径 ${Math.round((0.48 + 0.07 * l) * 100)}cm。はじめは 48cm）` },
    { id: 'ironRim', kind: '守り', name: '鉄の縁', icon: '▣', desc: (l) => `盾が丈夫になる（壊れるまでの本数 +${3 * l}）` },
    { id: 'insight', kind: '守り', name: '見切り', icon: '◎', desc: (l) => `はじきの受付が長くなる（+${(0.05 * l).toFixed(2)} 秒）` },
    { id: 'nimble', kind: '守り', name: '身軽', icon: '»', desc: (l) => `構えたままの歩きが速くなる（${(2.4 + 0.6 * l).toFixed(1)}m/秒。はじめは 2.4）` },
    { id: 'mend', kind: '守り', name: '自己修復', icon: '✚', desc: (l) => `盾に刺さった矢が ${pick([9, 6, 4], l)} 秒ごとに 1 本抜けて、盾が直る` },
    { id: 'amulet', kind: '守り', name: '身代わりのお守り', icon: '✦', desc: (l) => `体に当たっても ${l} 回まで耐える（チェックポイントを踏むと回復）` },
    // ---- 新しい技 ----
    { id: 'dodge', kind: '技', key: 'Space', name: '回避ステップ', icon: '⇆', desc: (l) => `Space で進む向きへ素早く跳ぶ（${pick([2.6, 3.0, 3.4], l)}m・待ち ${pick([1.6, 1.1, 0.7], l)} 秒）` },
    { id: 'bash', kind: '技', key: '左クリック', name: '盾の打ち', icon: '◆', desc: (l) => `左クリックで盾を突き出す。丸太や石を押し返し、刺さった矢を${l >= 3 ? 'すべて' : pick([3, 6], l) + ' 本まで'}落とす（待ち ${pick([4, 3, 2], l)} 秒）` },
    { id: 'focus', kind: '技', key: 'Q', name: '集中', icon: '◔', desc: (l) => `Q で ${pick([3, 4, 5], l)} 秒間まわりがゆっくりになる（自分はふつうに動ける・待ち ${pick([15, 12, 9], l)} 秒）` },
    { id: 'reflect', kind: '技', name: '跳ね返し', icon: '↺', desc: (l) => `はじいた矢が撃った射手へ飛んでいき、当たると倒せる（ねらいの正確さ ${['ふつう', '高い', 'ほぼ必中'][l - 1]}）` },
    { id: 'hawk', kind: '技', name: '鷹の目', icon: '◉', desc: (l) => `射手が弓を引く時間が ${20 * l}% 長くなり、予告を見てから構える余裕ができる` },
    { id: 'sprint', kind: '守り', name: '疾走', icon: '➶', desc: (l) => `走る速さが ${15 * l}% 上がる（Shift）` },
  ];
  const MAX = 3;

  const A = (SB.Abil = { defs: DEFS, lv: {}, history: [], MAX });
  const lv = (A.level = (id) => A.lv[id] || 0);
  A.def = (id) => DEFS.find((d) => d.id === id);
  A.reset = function () { A.lv = {}; A.history = []; };
  // 候補を 3 つ（Lv3 になったものは出ない）
  A.offer = function (n) {
    const c = DEFS.filter((d) => lv(d.id) < MAX).slice();
    for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
    return c.slice(0, n || 3).map((d) => d.id);
  };
  A.gain = function (id, cp) { A.lv[id] = lv(id) + 1; A.history.push({ id, cp }); };
  // 倒れたとき: 最後にもらった能力がこのチェックポイントのものなら失う
  A.loseLastAt = function (cp) {
    const h = A.history[A.history.length - 1];
    if (!h || h.cp !== cp) return null;
    A.history.pop(); A.lv[h.id] = Math.max(0, lv(h.id) - 1); if (!A.lv[h.id]) delete A.lv[h.id];
    return h.id;
  };

  // ---- 効き目（ゲーム側はここから値を読む） ----
  A.shieldR = () => 0.48 + 0.07 * lv('bigShield');
  A.shieldHP = (base) => base + 3 * lv('ironRim');
  A.parryWindow = (base) => base + 0.05 * lv('insight');
  A.guardSpeed = () => 2.4 + 0.6 * lv('nimble');
  A.runMul = () => 1 + 0.15 * lv('sprint');
  A.dodge = () => lv('dodge') ? { dist: pick([2.6, 3.0, 3.4], lv('dodge')), cd: pick([1.6, 1.1, 0.7], lv('dodge')) } : null;
  A.bash = () => lv('bash') ? { drop: lv('bash') >= 3 ? 99 : pick([3, 6], lv('bash')), cd: pick([4, 3, 2], lv('bash')) } : null;
  A.focus = () => lv('focus') ? { dur: pick([3, 4, 5], lv('focus')), cd: pick([15, 12, 9], lv('focus')) } : null;
  A.reflectSpread = () => lv('reflect') ? pick([3, 1.2, 0.3], lv('reflect')) : null;
  A.amulets = () => lv('amulet');
  A.drawMul = () => 1 + 0.2 * lv('hawk');
  A.mendEvery = () => lv('mend') ? pick([9, 6, 4], lv('mend')) : 0;

  // ---- 選ぶ画面 ----
  let onPick = null, current = [];
  A.isOpen = () => !!onPick;
  A.show = function (ids, cb, title) {
    current = ids; onPick = cb;
    const box = document.getElementById('choice-cards'); box.innerHTML = '';
    document.getElementById('choice-title').textContent = title || 'チェックポイント';
    ids.forEach((id, i) => {
      const d = A.def(id), cur = lv(id), next = cur + 1;
      const b = document.createElement('button'); b.className = 'card-btn ' + (d.kind === '技' ? 'tech' : 'guard');
      b.innerHTML = `<span class="num">${i + 1}</span><span class="icon">${d.icon}</span><span class="name">${d.name}</span>` +
        `<span class="lv">${cur ? `強化 Lv${cur} → <b>Lv${next}</b>` : '<b>新しい能力</b>'}</span>` +
        `<span class="kind">${d.kind}${d.key ? '・' + d.key : ''}</span><span class="desc">${d.desc(next)}</span>`;
      b.addEventListener('click', () => A.choose(i));
      box.appendChild(b);
    });
    document.getElementById('choice').classList.add('show');
    const first = box.querySelector('button'); if (first) first.focus();
  };
  // 選ばずに閉じる（友達と遊んでいて、選んでいる間に終わったとき）
  A.cancel = function () { onPick = null; current = []; document.getElementById('choice').classList.remove('show'); };
  A.choose = function (i) {
    if (!onPick || i < 0 || i >= current.length) return;
    const cb = onPick, id = current[i];
    onPick = null; current = [];
    document.getElementById('choice').classList.remove('show');
    cb(id);
  };
  addEventListener('keydown', (e) => {
    if (!onPick) return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code);
    if (n >= 0) { e.preventDefault(); A.choose(n % 3); }
  });

  // ---- 持っている能力の表示（右下） ----
  A.renderList = function (cds) {
    const el = document.getElementById('abil-list'); if (!el) return;
    const own = DEFS.filter((d) => lv(d.id));
    el.innerHTML = own.map((d) => {
      const cd = cds && cds[d.id];
      const ready = !cd || cd.left <= 0;
      const pct = cd && cd.total ? Math.max(0, Math.min(1, cd.left / cd.total)) : 0;
      return `<div class="ab ${d.kind === '技' ? 'tech' : 'guard'} ${ready ? '' : 'cool'}"><span class="icon">${d.icon}</span><span class="t">${d.name}<small>Lv${lv(d.id)}${d.key ? '・' + d.key : ''}${cd && cd.label ? '・' + cd.label : ''}</small></span>${cd && cd.total ? `<i style="width:${(1 - pct) * 100}%"></i>` : ''}</div>`;
    }).join('');
  };
})();
