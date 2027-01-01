// '함께 보기' 창: 넷의 오늘 할 일 · 밀린 일 · 코멘트 · 도장
import { remove, ref } from 'firebase/database';
import { db, ensureUser, manifest, CHARS, MAX_TODOS, MAX_TEXT, el } from './fb.js';
import { play, setSoundSettings } from './sound.js';
import { startOfDay, dragging, daysBetween, firstDay, CARRY_DAYS, fmtMin, pastName, whenText, stateOf, worksOn, addDays, dayItems, dayResult, lateItems, quitItems, allStamped, membersOn, deadlineOf, prevWorkday, WHY } from './together.js';
import { dayKey } from './time.js';
import * as D from './together-db.js';
import { initPages } from './pages.js';

const $ = (s) => document.querySelector(s);
const BG = { black_cat: '#eae1f4', hamster: '#f9e4ec', squirrel: '#e0efe0', chick: '#fff4ba' };
let uid = null, config = {}, store = null;
let sel = null;            // { owner, id }
let tab = 'new';           // 밀린 일: new | old | quit
const stamped = new Map(); // 이미 찍혀 있던 도장 (새로 찍힐 때만 쾅)
let msgT = 0;
const say = (t, ms = 3500) => { const m = $('#msg'); m.textContent = t || ''; m.classList.toggle('show', !!t); clearTimeout(msgT); if (t) msgT = setTimeout(() => say(''), ms); };
const fail = (e) => { console.error(e); say(store && store.denied || (e && /permission/i.test(`${e.code} ${e.message}`)) ? '저장하지 못했어요. Firebase 규칙을 새로 바꿨는지 확인해 주세요.' : '저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); };
const me = () => ({ uid, name: config.name, char: config.char });
const quiet = () => store.plans[uid] && store.plans[uid].place === 'office';
const face = (id) => { const u = store.users[id]; return u && manifest[u.char] ? manifest[u.char].face : 'assets/ui/app_icon.png'; };
const name = (id) => String((store.users[id] && store.users[id].name) || '친구');
const pick = (owner, id) => { sel = { owner, id }; $('#talkIn').value = ''; render(); };
const isSel = (owner, id) => !!sel && sel.owner === owner && sel.id === id;
const check = async (t, late) => { try { const d = await D.toggleDone(uid, t); if (d && !quiet()) play('complete'); if (d && late) sayUndo(t); } catch (e) { fail(e); } };
// 밀린 일은 체크하면 목록에서 빠지므로 잠깐 되돌릴 수 있게
function sayUndo(t) {
  say(`‘${t.text}’ 완료했어요`, 7000);
  const b = el('button', { class: 'undo', text: '되돌리기' });
  b.addEventListener('click', async () => { say(''); const cur = store.todos[uid] && store.todos[uid][t.id]; if (cur && cur.done) { try { await D.toggleDone(uid, { id: t.id, ...cur }); } catch (e) { fail(e); } } });
  $('#msg').append(b);
}
const badge = (owner, id) => { const n = D.talkOf(store, owner, id).length; return n ? el('span', { class: 'n', text: String(n), title: `코멘트 ${n}개` }) : null; };

// 못 끝내고 이어 온 것은 며칠째인지 글 뒤에
const nth = (t) => { const n = t.done ? 0 : daysBetween(firstDay(t), Date.now()); return n > 0 ? el('em', { class: 'nth', text: ` ${n}일째` }) : null; };
function stateText(id, st) {
  const p = store.plans[id];
  if (!p) return '';
  if (st === 'rest') return '쉬는 날';
  if (st === 'after') return '퇴근했어요';
  if (st === 'before') return `${fmtMin(p.start)}에 시작`;
  return p.end < 1440 ? `${fmtMin(p.end)}까지` : '';
}
function column(id) {
  const now = Date.now(), u = store.users[id], p = store.plans[id], mine = id === uid;
  const todos = store.todos[id] || {}, st = stateOf(p, now);
  const items = dayItems(todos, now).filter((t) => !t.gone).slice(0, MAX_TODOS).sort((a, b) => !!b.must - !!a.must); // 오늘 꼭이 맨 위
  const r = dayResult(todos, p, now), sub = stateText(id, st);
  const col = el('div', { class: 'col' }); col.style.background = BG[u.char] || '#eee';
  col.append(el('div', { class: 'who' }, el('img', { src: face(id), alt: '' }),
    el('div', { class: 'nm' }, el('b', { text: name(id) + (mine ? ' (나)' : '') }), sub ? el('div', { class: 'st', text: sub }) : null),
    items.length ? el('span', { class: 'ct', text: `${r.done}/${r.n}` }) : null));
  for (const t of items) {
    const cb = el('button', { class: 'cb', title: mine ? (t.done ? '완료 취소' : '완료') : '' }, el('img', { src: t.done ? 'assets/ui/checkbox_checked.png' : 'assets/ui/checkbox_empty.png', alt: t.done ? '했어요' : '아직' }));
    if (mine) cb.addEventListener('click', () => check(t)); else cb.disabled = true;
    const tx = el('button', { class: 'tx', title: '눌러서 코멘트 보기' }, el('span', { class: 't' }, t.text, nth(t)), badge(id, t.id));
    tx.addEventListener('click', () => pick(id, t.id));
    let must = t.must ? el(mine ? 'button' : 'span', { class: 'must', text: '오늘 꼭' }) : mine && !t.done && !r.must ? el('button', { class: 'must off', text: '꼭?', title: '오늘 꼭 할 것으로 정하기' }) : null;
    if (must && mine) must.addEventListener('click', () => D.setMust(uid, todos, t.id).catch(fail));
    col.append(el('div', { class: 'it' + (t.done ? ' done' : '') + (isSel(id, t.id) ? ' sel' : '') }, cb, tx, must));
  }
  if (mine && items.length < MAX_TODOS) {
    const inp = el('input', { class: 'add', maxlength: String(MAX_TEXT), placeholder: items.length ? '더 적기' : '오늘 할 일 적기' });
    inp.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' || e.isComposing || !inp.value.trim()) return;
      const v = inp.value; inp.value = '';
      try { const why = await D.addTodo(uid, v, store.todos[uid] || {}); if (why) say(why); } catch (er) { inp.value = v; fail(er); }
    });
    col.append(inp);
  }
  if (!items.length && !mine) {
    const calm = !p || st !== 'on';
    const none = el('div', { class: 'none' + (calm ? ' calm' : '') }, el('img', { class: 'p', src: `assets/characters/${u.char}/${u.char}_${calm ? 'rest_01' : 'sit_01'}.png`, alt: '' }),
      el('b', { text: !p ? '아직 새 버전이 아니에요' : st === 'rest' ? '오늘은 쉬어요' : st === 'before' ? '아직 시작 전이에요' : st === 'after' ? '퇴근했어요' : '아직 안 적었어요' }));
    if (p && st === 'on') {
      const b = el('button', { class: 'go' }, el('img', { src: 'assets/props/poke_finger.png', alt: '' }), '적으라고 콕 찌르기');
      b.addEventListener('click', async () => { b.disabled = true; try { say(await D.sendNudge(me(), store, id)); } catch (e) { fail(e); } b.disabled = false; });
      none.append(b);
    }
    col.append(none);
  }
  if (r.stamp) {
    const was = stamped.get(id);
    const s = el('img', { class: 'stamp' + (was === false ? ' new' : ''), src: 'assets/ui/stamp.png', alt: '참 잘했어요' });
    col.append(s);
    if (was === false && !mine && !quiet()) play('complete', { fromFriend: true });
  }
  stamped.set(id, r.stamp);
  return col;
}
function lateRow(owner, t) {
  const mine = owner === uid;
  const cb = mine && tab === 'new' ? el('button', { class: 'cb', title: '했어요 (완료로 바뀌어요)' }, el('img', { src: 'assets/ui/checkbox_empty.png', alt: '아직' })) : null;
  if (cb) cb.addEventListener('click', () => check(t, true));
  const tx = el('button', { class: 'tx' }, el('span', { class: 't', text: t.text }));
  tx.addEventListener('click', () => pick(owner, t.id));
  return el('div', { class: 'lr' + (isSel(owner, t.id) ? ' sel' : '') }, el('img', { class: 'f', src: face(owner), alt: name(owner), title: name(owner) }), cb, tx,
    el('span', { class: 'dd', text: tab === 'quit' ? '그만둠' : tab === 'old' ? `${whenText(firstDay(t), Date.now())} 못 함` : `${t.days}일째` }), mine && tab === 'new' ? toToday(t) : null, el('span', { class: 'wy' + (t.why ? '' : ' no'), text: WHY[t.why] || '' }), badge(owner, t.id));
}
const toToday = (t) => { const b = el('button', { class: 'tt', text: '오늘로', title: '오늘 할 일에 넣기' }); b.addEventListener('click', async () => { try { say(await D.moveTodo(uid, store.todos[uid], t, 0) || '오늘 할 일에 넣었어요'); } catch (e) { fail(e); } }); return b; };
function renderLate() {
  const now = Date.now(), all = { new: [], old: [], quit: [] };
  for (const id of ids()) {
    for (const t of lateItems(store.todos[id], store.plans[id], now)) all[t.old ? 'old' : 'new'].push([id, t]);
    for (const t of quitItems(store.todos[id])) all.quit.push([id, t]);
  }
  for (const k of ['new', 'old']) all[k].sort((a, b) => (b[0] === uid) - (a[0] === uid) || b[1].days - a[1].days);
  const tabs = $('#ltabs'); tabs.textContent = '';
  for (const [k, label] of [['new', '최근 7일'], ['old', '오래된 것'], ['quit', '그만둔 것']]) {
    const b = el('button', { class: 'lt' + (tab === k ? ' on' : ''), text: label + (all[k].length ? ` ${all[k].length}` : '') });
    b.addEventListener('click', () => { tab = k; render(); }); tabs.append(b);
  }
  const box = $('#late'), y = box.scrollTop; box.textContent = '';
  if (!all[tab].length) box.append(el('div', { class: 'emp', text: { new: ids().some((id) => dragging(store.todos[id], store.plans[id], now).length > lateItems(store.todos[id], store.plans[id], now).length) ? '못 끝낸 일은 오늘 할 일로 이어졌어요' : '밀린 일이 없어요. 최고!', old: '못 한 일로 박제된 것이 없어요', quit: '그만둔 일이 없어요' }[tab] }));
  for (const [id, t] of all[tab]) box.append(lateRow(id, t));
  box.scrollTop = y;
}
function act(label, fn, on) { const b = el('button', { class: 'act' + (on ? ' on' : ''), text: label }); b.addEventListener('click', async () => { try { const r = await fn(); if (r) say(r); } catch (e) { fail(e); } }); return b; }
function renderTalk() {
  const t = sel && store.todos[sel.owner] && store.todos[sel.owner][sel.id] ? { id: sel.id, ...store.todos[sel.owner][sel.id] } : null;
  const acts = $('#acts'), box = $('#talk'); acts.textContent = ''; box.textContent = '';
  $('#talkIn').disabled = $('#talkGo').disabled = !t || store.denied;
  if (!t) { $('#talkTitle').textContent = '코멘트'; box.append(el('div', { class: 'emp', text: '할 일을 누르면 코멘트를 남길 수 있어요' })); return; }
  $('#talkTitle').textContent = `${name(sel.owner)} · ${t.text}`; $('#talkTitle').title = t.text;
  const today = dayKey(Date.now()) === dayKey(Number(t.createdAt)), future = Number(t.createdAt) > Date.now();
  const days = daysBetween(firstDay(t), Date.now()), drag = days > 0 && !future; // 못 끝내고 끌고 있는 것
  const fixed = !today && !future && !t.done && !t.quit && days > CARRY_DAYS;     // 7일이 지나 못 한 일로 굳은 것
  if (fixed) acts.append(el('span', { class: 'fx', text: `7일 안에 못 끝내서 ‘못 한 일’로 남았어요` }));
  else if (sel.owner === uid && !t.done) {
    if (t.quit) acts.append(act('다시 하기로', async () => { const why = await D.moveTodo(uid, store.todos[uid], t, 0); if (why) return why; await D.setQuit(uid, t, false); tab = 'new'; }));
    else {
      if (!today && !future) acts.append(act('오늘로', () => D.moveTodo(uid, store.todos[uid], t, 0)));
      if (!future) acts.append(act('내일로', async () => { const why = await D.moveTodo(uid, store.todos[uid], t, 1); return why || '내일 할 일로 옮겼어요'; }));
      if (drag) acts.append(act('그만두기', () => D.setQuit(uid, t, true)));
      if (drag) acts.append(el('i', { class: 'br' }), el('span', { class: 'why', text: '왜 밀렸어?' }));
      if (drag) for (const [k, label] of Object.entries(WHY)) acts.append(act(label, () => D.setWhy(uid, t, t.why === k ? null : k), t.why === k));
    }
  }
  if (sel.owner === uid && !t.done && !future && !fixed && (drag || t.quit)) { // 잘못 적은 것·시험 삼아 적은 것: 두 번 눌러 지우기
    const b = act('지우기', async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 지울까?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '지우기'; } }, 3000); return ''; } await D.trashTodo(uid, t); sel = null; render(); return '지웠어요. 하루 동안 휴지통에 있어요'; });
    const br = acts.querySelector('.br'); acts.insertBefore(b, br);
  }
  const list = D.talkOf(store, sel.owner, t.id);
  if (!list.length) box.append(el('div', { class: 'emp', text: '아직 코멘트가 없어요. 첫마디를 남겨 보세요' }));
  for (const c of list) {
    const x = c.uid === uid || sel.owner === uid ? el('button', { text: '×', title: '지우기' }) : null;
    if (x) x.addEventListener('click', () => remove(ref(db, `together/talk/${sel.owner}/${t.id}/${c.cid}`)).catch(fail));
    box.append(el('div', { class: 'cm' }, el('img', { src: face(c.uid), alt: name(c.uid), title: name(c.uid) }), el('span', { text: c.text }), c.ts ? el('small', { text: whenText(c.ts, Date.now()), title: new Date(c.ts).toLocaleString('ko-KR', { dateStyle: 'long', timeStyle: 'short' }) }) : null, x));
  }
  box.scrollTop = box.scrollHeight;
}
const ids = () => Object.keys(store.users).sort((a, b) => (b === uid) - (a === uid) || CHARS.indexOf(store.users[a].char) - CHARS.indexOf(store.users[b].char)).slice(0, 4);
function renderTop() {
  const now = Date.now(), d = new Date(now), p = store.plans[uid];
  $('#day').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${d.toLocaleDateString('ko-KR', { weekday: 'short' })})`;
  let text = '';
  if (store.denied) text = '코멘트와 알림은 Firebase 규칙을 바꾼 뒤에 쓸 수 있어요';
  else if (!p) text = '‘내 시간 정하기’를 하면 알림과 도장이 시작돼요';
  else {
    const on = membersOn(store.users, store.plans, now), res = on.map((id) => dayResult(store.todos[id], store.plans[id], now));
    const mine = dayResult(store.todos[uid], p, now), prev = prevWorkday(p, now);
    const y = startOfDay(prev) < startOfDay(p.since) ? 0 : dayItems(store.todos[uid], prev).filter((t) => !t.done && !t.quit).length;
    if (allStamped(store.users, store.plans, store.todos, now)) text = '오늘 모두 참 잘했어요!';
    else if (mine.n && !mine.must) text = '오늘 꼭 할 것 하나를 골라야 도장을 받을 수 있어요';
    else if (y && now < deadlineOf(p, prev)) text = `${pastName(prev, now)} 못 한 것 ${y}개는 오후 2시까지 체크하면 인정돼요`;
    else text = `도장 ${res.filter((r) => r.stamp).length}개 / 나온 사람 ${on.length}명`;
  }
  $('#say').textContent = text;
  $('#plan').textContent = p ? '내 시간 바꾸기' : '내 시간 정하기'; $('#plan').disabled = store.denied;
  const plus = p && stateOf(p, now) === 'after' ? 1 : 0; // 퇴근 뒤에는 '내일 쉬기'
  const key = p ? dayKey(addDays(now, plus)) : '', on = !!(p && p.rests[key]);
  const b = $('#rest'); b.style.display = p && (on || worksOn(p, addDays(now, plus))) ? '' : 'none';
  b.textContent = on ? `${plus ? '내일' : '오늘'} 쉬기 취소` : `${plus ? '내일은' : '오늘은'} 쉬어요`;
  b.onclick = () => D.setRest(uid, p, plus, !on).catch(fail);
}
let queued = false;
function render() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); }
function draw() {
  if (!store || !uid || !store.ready) return;
  const a = document.activeElement, typing = a && a.classList.contains('add') ? { v: a.value, s: a.selectionStart, focus: true } : { v: ($('.add') || {}).value || '' };
  if (typing.focus && composing) { setTimeout(render, 400); return; } // 한글 조합 중에 다시 그리면 글자가 깨진다
  renderTop();
  const box = $('#cols'); box.textContent = '';
  for (const id of ids()) box.append(column(id));
  const add = $('.add'); if (add && typing.v) add.value = typing.v;
  if (add && typing.focus) { add.focus(); if (typing.v) add.setSelectionRange(typing.s, typing.s); }
  renderLate(); renderTalk(); pages.draw();
}
let composing = false;
document.addEventListener('compositionstart', () => { composing = true; });
document.addEventListener('compositionend', () => { composing = false; });

let pages = null;
async function main() {
  pages = initPages({ uid: () => uid, me, store: () => store, ids, face, name, say, fail, play, quiet });
  config = await window.api.getConfig(); setSoundSettings(config.sound);
  window.api.onConfigChanged((c) => { config = c; setSoundSettings(c.sound); });
  window.api.onTogetherPick((t) => { if (t.tab) { pages.show(t.tab); return; } pages.show('today'); sel = t; const x = store && store.todos[t.owner] && store.todos[t.owner][t.id]; if (x && lateItems({ a: x }, store.plans[t.owner], Date.now()).some((i) => i.old)) tab = 'old'; render(); });
  $('#min').addEventListener('click', () => window.api.togetherMin());
  $('#close').addEventListener('click', () => window.api.togetherClose());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) window.api.togetherClose(); });
  $('#plan').addEventListener('click', () => window.api.openNews('plan'));
  const send = async () => {
    const v = $('#talkIn').value.trim(); if (!v || !sel) return;
    const t = store.todos[sel.owner] && store.todos[sel.owner][sel.id]; if (!t) return;
    $('#talkIn').value = '';
    try { await D.sendTalk(me(), sel.owner, { id: sel.id, ...t }, v, !!store.plans[sel.owner]); } catch (e) { $('#talkIn').value = v; fail(e); }
  };
  $('#talkGo').addEventListener('click', send);
  $('#talkIn').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) send(); });
  try { uid = (await ensureUser()).uid; } catch (e) { $('#say').textContent = '연결하지 못했어요. 인터넷 연결을 확인해 주세요.'; return; }
  store = D.watchTogether((s) => { store = s; render(); });
  pages.start();
  let day = dayKey(Date.now());
  setInterval(() => { const k = dayKey(Date.now()); if (k !== day) { day = k; stamped.clear(); } render(); }, 30000);
}
main();
window.__together = { get pages() { return pages; }, get store() { return store; }, draw };
