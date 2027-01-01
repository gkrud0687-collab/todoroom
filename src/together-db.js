// '함께 보기'가 쓰는 데이터 읽기·쓰기 (함께 보기 창과 캐릭터 창이 같이 씀)
import { ref, onValue, push, update, set, get, runTransaction, serverTimestamp } from 'firebase/database';
import { db, todaysTodos, MAX_TODOS, MAX_TEXT } from './fb.js';
import { sendEvent, sendMail, monthKey, dndActive } from './events.js';
import { elapsedOf, dayKey } from './time.js';
import { cleanPlan, movePatch, carryList, worksOn, addDays, startOfDay, stateOf, TALK_MAX, DEFAULT_PLANS } from './together.js';

// store = { users, plans, todos, talk, online, ready, denied }. onChange 는 바뀔 때마다 부른다.
export function watchTogether(onChange) {
  const store = { users: {}, plans: {}, todos: {}, talk: {}, online: {}, ready: false, denied: false };
  const got = {}; const subs = new Map();
  const tell = (k) => { got[k] = true; store.ready = !!(got.users && got.plans && got.online) && Object.keys(store.users).every((id) => got['t:' + id]); onChange(store, k); };
  onValue(ref(db, 'users'), (s) => {
    store.users = Object.fromEntries(Object.entries(s.val() || {}).filter(([, u]) => u && u.char));
    for (const id of Object.keys(store.users)) if (!subs.has(id)) subs.set(id, onValue(ref(db, `todos/${id}`), (t) => { store.todos[id] = t.val() || {}; tell('t:' + id); }, () => { store.todos[id] = {}; tell('t:' + id); }));
    tell('users');
  }, () => tell('users'));
  onValue(ref(db, 'presence'), (s) => { store.online = s.val() || {}; tell('online'); }, () => tell('online'));
  // Firebase 규칙을 아직 안 바꿨으면 여기서 막힌다 (denied)
  onValue(ref(db, 'together/plans'), (s) => {
    store.denied = false; store.plans = {};
    for (const [id, p] of Object.entries(s.val() || {})) { const c = cleanPlan(p); if (c) store.plans[id] = c; }
    tell('plans');
  }, () => { store.denied = true; tell('plans'); });
  onValue(ref(db, 'together/talk'), (s) => { store.talk = s.val() || {}; tell('talk'); }, () => {});
  return store;
}

export const talkOf = (store, owner, id) => Object.entries((store.talk[owner] && store.talk[owner][id]) || {}).map(([cid, c]) => ({ cid, ...c })).filter((c) => c.text).sort((a, b) => (a.ts || 0) - (b.ts || 0));

export async function savePlan(uid, p, old) {
  const base = DEFAULT_PLANS[p.place] || DEFAULT_PLANS.home;
  await update(ref(db, `together/plans/${uid}`), { place: base.place, start: p.start, end: p.end, off: p.off || '', since: (old && old.since) || Date.now() });
}
// 오늘(0) 또는 내일(1) 쉬기 켜고 끄기. 20일 지난 것은 치운다.
export async function setRest(uid, plan, plus, on, now = Date.now()) {
  const patch = { [dayKey(addDays(now, plus))]: on ? true : null };
  const old = dayKey(addDays(now, -20));
  for (const k of Object.keys((plan && plan.rests) || {})) if (k < old) patch[k] = null;
  await update(ref(db, `together/plans/${uid}/rests`), patch);
}

// 영양제: 하루 한 번 체크. 무엇을 먹는지는 저장하지 않는다. (내 시간 칸 안에 둬서 Firebase 규칙을 안 바꿔도 된다)
export async function setPill(uid, plan, day, on, now = Date.now()) {
  const patch = { [day]: on ? true : null }, old = dayKey(addDays(now, -60));
  for (const k of Object.keys((plan && plan.pills) || {})) if (k < old) patch[k] = null;
  await update(ref(db, `together/plans/${uid}/pills`), patch);
}

export async function addTodo(uid, text, todos) {
  text = String(text || '').trim().slice(0, MAX_TEXT); if (!text) return '';
  if (todaysTodos(todos).length >= MAX_TODOS) return `오늘 할 일은 ${MAX_TODOS}개까지 적을 수 있어요`;
  await push(ref(db, `todos/${uid}`), { text, done: false, createdAt: Date.now() });
  return '';
}
// 할 일 창의 체크와 똑같이: 타이머 멈춤, 간식은 하나에 한 번
export async function toggleDone(uid, t) {
  const done = !t.done;
  const patch = { done, doneAt: done ? Date.now() : null };
  if (done && t.runningSince) { patch.elapsed = elapsedOf(t); patch.runningSince = null; }
  const reward = done && !t.rewarded; if (reward) patch.rewarded = true;
  await update(ref(db, `todos/${uid}/${t.id}`), patch);
  if (reward) runTransaction(ref(db, `rewards/${uid}/${monthKey(Date.now())}`), (n) => (Number(n) || 0) + 1).catch(() => {});
  return done;
}
export async function setMust(uid, todos, id) { // 하루에 하나만
  const patch = {}; const cur = todos[id];
  for (const t of todaysTodos(todos)) if (t.must && t.id !== id) patch[`${t.id}/must`] = null;
  patch[`${id}/must`] = cur && cur.must ? null : true;
  await update(ref(db, `todos/${uid}`), patch);
}
export async function moveTodo(uid, todos, t, plus) {
  const now = Date.now();
  const day = startOfDay(addDays(now, plus)), next = addDays(day, 1);
  const n = Object.values(todos).filter((x) => x && !x.quit && Number(x.createdAt) >= day && Number(x.createdAt) < next).length;
  if (n >= MAX_TODOS) return `${plus ? '내일' : '오늘'} 할 일이 벌써 ${MAX_TODOS}개예요. 하나를 먼저 정리해 주세요`;
  await update(ref(db, `todos/${uid}/${t.id}`), movePatch(t, plus, now));
  return '';
}
// 못 끝낸 일을 오늘 할 일로 이어 오기. 하루에 한 번 (두 컴퓨터여도 한 번이 되게 날짜를 같이 적는다)
export async function carryOver(uid, store, now = Date.now()) {
  const plan = store.plans[uid], today = dayKey(now);
  if (!plan || plan.carried === today || !worksOn(plan, now)) return 0;
  const list = carryList(store.todos[uid] || {}, plan, now, MAX_TODOS), patch = { [`together/plans/${uid}/carried`]: today };
  list.forEach((t, i) => { const p = movePatch(t, 0, now + i); delete p.runningSince; for (const [k, v] of Object.entries(p)) patch[`todos/${uid}/${t.id}/${k}`] = v; });
  await update(ref(db), patch);
  return list.length;
}
// 기록 없이 지우기. 할 일 창의 ×와 같이 휴지통에 하루 남는다
export const trashTodo = (uid, t) => update(ref(db), { [`todos/${uid}/${t.id}`]: null, [`trash/${uid}/${t.id}`]: { text: String(t.text || ''), done: !!t.done, createdAt: Number(t.createdAt) || Date.now(), deletedAt: Date.now(), reason: '함께 보기에서 지움' } });
export const setQuit = (uid, t, on) => update(ref(db, `todos/${uid}/${t.id}`), { quit: on ? Date.now() : null, runningSince: null });
export const setWhy = (uid, t, why) => update(ref(db, `todos/${uid}/${t.id}`), { why: why || null });

export async function sendTalk(me, owner, todo, text, tell = true) { // tell: 아직 업데이트 전인 친구의 쪽지함에는 넣지 않는다
  text = String(text || '').trim().slice(0, TALK_MAX); if (!text) return;
  await push(ref(db, `together/talk/${owner}/${todo.id}`), { uid: me.uid, text, ts: serverTimestamp() });
  if (tell && owner !== me.uid) await sendMail(me, [owner], { type: 'talk', text, todoText: String(todo.text).slice(0, 60) }).catch(() => {});
}

// '적으라고 콕 찌르기': 퇴근·쉬는 중이면 쪽지함에만 남아서 다음에 켤 때 뜬다. 돌려주는 값 = 화면에 보여 줄 말
const NUDGE_COOL = 10 * 60000;
export async function sendNudge(me, store, to, what) {
  const key = `todoroom.nudge.${to}`; let last = 0;
  try { last = Number(localStorage.getItem(key)) || 0; } catch {}
  const wait = NUDGE_COOL - (Date.now() - last);
  if (wait > 0) return `방금 찔렀어요 (${Math.ceil(wait / 60000)}분 뒤에 또)`;
  const p = store.plans[to]; const on = store.online[to];
  const st = p ? stateOf(p, Date.now()) : 'on';
  if (st === 'rest') return '오늘은 쉬는 날이라 안 찔러요';
  if (on && dndActive(on.dnd)) return '방해 금지 중이라 지금은 못 찔러요';
  try { localStorage.setItem(key, String(Date.now())); } catch {}
  await sendMail(me, [to], { type: 'nudge', ...(what ? { todoText: String(what).slice(0, 60) } : {}) });
  const focusing = on && on.pomo && on.pomo.mode === 'focus';
  if (on && st === 'on' && !focusing) { // 모두의 화면에서 손가락이 콕
    const ids = Object.entries(store.online).filter(([, v]) => v && v.char).map(([k]) => k);
    await sendEvent(me, [...new Set([...ids, me.uid])], { type: 'prank', to, kind: 'poke', id: Math.random().toString(36).slice(2, 10) }).catch(() => {});
    return '콕 찔렀어요!';
  }
  return st === 'after' ? '퇴근해서 다음에 켤 때 전할게요' : '지금 안 켜져 있어서, 켜면 전할게요';
}
export async function cheerLast(me, owner, todos, phrase) {
  const t = todaysTodos(todos).filter((x) => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))[0]; if (!t) return;
  await set(ref(db, `todos/${owner}/${t.id}/cheers/${me.uid}`), Date.now()).catch(() => {});
  await sendEvent(me, [owner, me.uid], { type: 'cheer', to: owner, phrase, todoId: t.id }).catch(() => {});
  sendMail(me, [owner], { type: 'cheer', phrase, todoText: String(t.text).slice(0, 60) }).catch(() => {});
}
// 나중에 달력에 도장을 모으려고 날마다 결과를 남겨 둔다 (할 일은 15일 뒤에 지워지므로)
export const saveDay = (uid, ts, r) => set(ref(db, `together/days/${dayKey(ts)}/${uid}`), { n: r.n, done: r.done, stamp: !!r.stamp, ...(r.all ? { all: true } : {}) });
// 지워진 할 일에 달려 있던 코멘트 치우기 (내 것만, 이틀 지난 것)
export async function cleanTalk(uid, now = Date.now()) {
  const [talk, todos] = await Promise.all([get(ref(db, `together/talk/${uid}`)), get(ref(db, `todos/${uid}`))]);
  const have = todos.val() || {}, patch = {};
  for (const [id, list] of Object.entries(talk.val() || {})) {
    if (have[id] || Math.max(...Object.values(list).map((c) => Number(c.ts) || 0)) > now - 2 * 86400000) continue;
    for (const cid of Object.keys(list)) patch[`${id}/${cid}`] = null;
  }
  if (Object.keys(patch).length) await update(ref(db, `together/talk/${uid}`), patch);
}
