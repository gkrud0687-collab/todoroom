// '함께 보기'의 규칙만 모은 파일 (화면·네트워크 없음 → test/together.test.mjs 로 시험)
//
// together/plans/{uid} = { place:'home'|'office', start, end (분), off:'06' (쉬는 요일), rests:{'YYYY-MM-DD':true}, since }
// todos/{uid}/{id} 에 더해진 값
//   must    오늘 꼭 할 것 (하루 1개)
//   firstAt 처음 하려던 날   moved:{'YYYY-MM-DD':true} 그날 못 하고 날짜를 바꿈
//   quit    그만두기로 한 시각   why 미룬 이유 (time | hate | big)
import { DAY_MS, dayKey } from './time.js';

export const WHY = { time: '시간 부족', hate: '하기 싫음', big: '너무 큰 일' };
export const TALK_MAX = 80;
export const LATE_HOUR = 14;        // 어제 것은 다음 날(나오는 날) 오후 2시까지 체크하면 인정
export const GRACE_MIN = 60;        // 시작하고 1시간은 '안 적었대'라고 하지 않음
export const DEFAULT_PLANS = {
  home: { place: 'home', start: 11 * 60, end: 24 * 60, off: '' },
  office: { place: 'office', start: 9 * 60, end: 18 * 60, off: '06' },
};

export const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const addDays = (ts, n) => { const d = new Date(startOfDay(ts)); d.setDate(d.getDate() + n); return d.getTime(); };
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);
export const pastName = (ts, now) => (daysBetween(ts, now) === 1 ? '어제' : '지난번');
// 코멘트 옆 날짜: 12.30 (해가 다르면 26.12.30)
export function whenText(ts, now) {
  const d = new Date(ts);
  return `${d.getFullYear() === new Date(now).getFullYear() ? '' : `${String(d.getFullYear()).slice(2)}.`}${d.getMonth() + 1}.${d.getDate()}`;
}
export const minuteOf = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
export const fmtMin = (m) => { const h = Math.floor(m / 60) % 24, n = m % 60; return `${h}시${n ? ` ${n}분` : ''}`; };

export function cleanPlan(p) {
  if (!p || typeof p !== 'object' || !p.since) return null;
  const base = DEFAULT_PLANS[p.place] || DEFAULT_PLANS.home;
  const num = (v, d) => { v = Math.round(Number(v)); return Number.isFinite(v) && v >= 0 && v <= 1440 ? v : d; };
  const start = num(p.start, base.start); let end = num(p.end, base.end);
  if (end <= start) end = 1440;
  return { place: p.place === 'office' ? 'office' : 'home', start, end, off: String(p.off || '').replace(/[^0-6]/g, ''), rests: p.rests || {}, pills: p.pills || {}, carried: p.carried || '', since: Number(p.since) };
}
export function worksOn(plan, ts) {
  return !!plan && !plan.off.includes(String(new Date(ts).getDay())) && !plan.rests[dayKey(ts)];
}
// 지금 이 사람은: new(아직 업데이트 전) | rest | before | on | after
export function stateOf(plan, now) {
  if (!plan) return 'new';
  if (!worksOn(plan, now)) return 'rest';
  const m = minuteOf(now);
  return m < plan.start ? 'before' : m >= plan.end ? 'after' : 'on';
}
export function nextWorkday(plan, ts) { let t = addDays(ts, 1); for (let i = 0; i < 30 && !worksOn(plan, t); i++) t = addDays(t, 1); return t; }
export function prevWorkday(plan, ts) { let t = addDays(ts, -1); for (let i = 0; i < 30 && !worksOn(plan, t); i++) t = addDays(t, -1); return t; }

export const listOf = (obj) => Object.entries(obj || {}).filter(([, t]) => t && typeof t.text === 'string').map(([id, t]) => ({ id, ...t }));

// 그날 하기로 한 것들. 못 끝내고 다음 날로 넘긴 것(moved)도 원래 날에 남는다.
// 넘긴 날에 그만두기로 한 것은 그날 목록에서 뺀다.
export function dayItems(todos, ts) {
  const key = dayKey(ts);
  return listOf(todos).flatMap((t) => {
    if (dayKey(Number(t.createdAt)) === key) return t.quit && dayKey(Number(t.quit)) === key ? [] : [t];
    if (t.moved && t.moved[key]) return [{ ...t, gone: true, must: t.moved[key] === 'must' }];
    return [];
  }).sort((a, b) => a.createdAt - b.createdAt);
}
export function deadlineOf(plan, ts) { const d = new Date(plan ? nextWorkday(plan, ts) : addDays(ts, 1)); d.setHours(LATE_HOUR, 0, 0, 0); return d.getTime(); }

// { n, done, must, stamp, at } — 도장: '오늘 꼭'이 있고 적은 것을 전부, 늦지 않게 끝냄
export function dayResult(todos, plan, ts) {
  const items = dayItems(todos, ts);
  const until = deadlineOf(plan, ts);
  const ok = (t) => !!t.done && (!t.doneAt || Number(t.doneAt) <= until);
  const done = items.filter(ok);
  const must = items.some((t) => t.must);
  return { n: items.length, done: done.length, must, stamp: items.length > 0 && must && done.length === items.length, at: Math.max(0, ...items.map((t) => Number(t.doneAt) || 0)) };
}
export function membersOn(users, plans, ts) {
  return Object.keys(users || {}).filter((id) => plans[id] && startOfDay(plans[id].since) <= startOfDay(ts) && worksOn(plans[id], ts));
}
export function allStamped(users, plans, todos, ts) {
  const ids = membersOn(users, plans, ts);
  return ids.length >= 2 && ids.every((id) => dayResult(todos[id], plans[id], ts).stamp);
}

// 못 끝낸 일은 7일째까지 날마다 '오늘 할 일'로 저절로 이어지고(carryList), 그 뒤에는 '못 한 일'로 굳는다(old).
// 함께 보기를 쓰기 시작한 날(since)부터 센다 → 업데이트하자마자 옛날 것이 쏟아지지 않게
export const CARRY_DAYS = 7;
export const firstDay = (t) => Number(t.firstAt) || Number(t.createdAt);
// 아직 못 끝낸 채 하루 넘게 끌고 있는 것 전부 (오늘 할 일로 이어 온 것도 포함)
export function dragging(todos, plan, now) {
  if (!plan) return [];
  const end = addDays(now, 1), from = startOfDay(plan.since);
  return listOf(todos).filter((t) => !t.done && !t.quit && Number(t.createdAt) < end && Number(t.createdAt) >= from)
    .map((t) => ({ ...t, days: daysBetween(firstDay(t), now) })).map((t) => ({ ...t, old: t.days > CARRY_DAYS }))
    .filter((t) => t.days > 0).sort((a, b) => b.days - a.days);
}
// 그중 오늘 할 일에 없는 것 = '밀린 일' 칸
export const lateItems = (todos, plan, now) => dragging(todos, plan, now).filter((t) => Number(t.createdAt) < startOfDay(now));
// 오늘로 이어 올 것: 오래된 것부터, 오늘 할 일이 max개가 될 때까지만
export function carryList(todos, plan, now, max = 5) {
  if (!worksOn(plan, now) || plan.carried === dayKey(now)) return [];
  return lateItems(todos, plan, now).filter((t) => !t.old).slice(0, Math.max(0, max - dayItems(todos, now).length));
}
export const quitItems = (todos) => listOf(todos).filter((t) => t.quit && !t.done).sort((a, b) => b.quit - a.quit);
// 15일 정리에서 남겨 둘 것 (아직 밀려 있는 일)
export const keepOld = (t, plan) => !!plan && !t.done && !t.quit && Number(t.createdAt) >= startOfDay(plan.since);

// 날짜 바꾸기 (0 = 오늘, 1 = 내일)
export function movePatch(t, plus, now) {
  const from = Number(t.createdAt), at = plus ? addDays(now, plus) + 60000 : now;
  return { createdAt: at, firstAt: firstDay(t), ...(dayKey(at) === dayKey(from) ? {} : { [`moved/${dayKey(from)}`]: t.must ? 'must' : true, must: null }), runningSince: null };
}

// ---------- 책·운동 ----------
const dayTs = (k) => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export function bookState(b, now) {
  if (b.done) return { k: 'done', t: '완독!' };
  const left = daysBetween(now, dayTs(b.goal));
  return left < 0 ? { k: 'late', t: `${-left}일 지남`, left } : { k: 'read', t: left ? `${left}일 남음` : '오늘까지', left };
}
// 이번 주(일~토) 날짜 7개
export const weekDays = (now) => { const s = addDays(now, -new Date(now).getDay()); return Array.from({ length: 7 }, (_, i) => dayKey(addDays(s, i))); };
export function weekCount(list, uid, now) { // 이번 주(일요일부터) 운동한 날 수
  const from = dayKey(addDays(now, -new Date(now).getDay()));
  return new Set(list.filter((r) => r.uid === uid && r.date >= from && r.date <= dayKey(now)).map((r) => r.date)).size;
}

// ---------- 알림 ----------
export const LATE_STEPS = [8, 7, 3]; // 3일째, 7일째(마지막 날), 8일째(못 한 일로 굳음)
const FRESH = 30 * 60000;
// c = { now, uid, users, plans, todos, online, fired:Set, nudge }  →  { show:[...], skip:[keys] }
// show: 지금 띄울 것, skip: 띄우지 않고 지나간 것으로 적어 둘 것
export function dueAlerts(c) {
  const { now, uid, users, plans, todos, fired } = c;
  const show = [], skip = [];
  const me = plans[uid];
  if (!me) return { show, skip };
  const today = dayKey(now), m = minuteOf(now), st = stateOf(me, now);
  const name = (id) => String((users[id] && users[id].name) || '친구');
  const friends = Object.keys(users).filter((id) => id !== uid && plans[id]);
  const res = (id, ts) => dayResult(todos[id], plans[id], ts);

  // 끝낸 사람 / 모두 끝냄: 쉬는 날에도 켜져 있으면 축하한다
  const prev = prevWorkday(me, now);
  for (const ts of [now, prev]) {
    const key = dayKey(ts);
    for (const id of membersOn(users, plans, ts)) {
      const r = res(id, ts); if (!r.stamp) continue;
      const k = `s:${key}:${id}:${r.n}`; if (fired.has(k)) continue;
      if (now - r.at < FRESH) show.push({ key: k, kind: id === uid ? 'mine' : 'friend', id, name: name(id), ts, late: ts !== now });
      else skip.push(k);
    }
    const ak = `a:${key}`;
    if (!fired.has(ak) && allStamped(users, plans, todos, ts)) show.push({ key: ak, kind: 'all', ids: membersOn(users, plans, ts), ts, late: ts !== now });
  }
  // 모두 끝난 도장이 뜰 때는 한 사람씩 알리는 것을 겹쳐 띄우지 않는다
  for (const a of show.filter((x) => x.kind === 'all')) for (let i = show.length - 1; i >= 0; i--) if (show[i].kind !== 'all' && show[i].ts === a.ts) skip.push(show.splice(i, 1)[0].key);
  if (st !== 'on') return { show, skip };

  const mine = res(uid, now);
  const board = (ts) => membersOn(users, plans, ts).map((id) => ({ id, name: name(id), ...res(id, ts), state: ts === now ? stateOf(plans[id], now) : 'on', seen: !!(c.online && c.online[id]) }));

  const mk = `m:${today}`;
  if (!fired.has(mk)) {
    const rows = !fired.has(`n:${dayKey(prev)}`) && startOfDay(prev) >= startOfDay(me.since) ? board(prev) : [];
    const some = rows.some((r) => r.n);
    const carried = dragging(todos[uid], me, now).filter((t) => Number(t.createdAt) >= startOfDay(now)).length;
    if (!mine.n || some || carried) show.push({ key: mk, kind: 'morning', empty: !mine.n, rows: some ? rows : [], day: prev, carried, lateOk: startOfDay(prev) >= startOfDay(me.since) && dayItems(todos[uid], prev).some((t) => !t.done && !t.quit) && now < deadlineOf(me, prev) });
    else skip.push(mk);
  }
  const empty = friends.filter((id) => !fired.has(`e:${today}:${id}`) && stateOf(plans[id], now) === 'on' && startOfDay(plans[id].since) <= startOfDay(now) && m >= plans[id].start + GRACE_MIN && !res(id, now).n);
  if (empty.length && m >= me.start + 5) show.push({ key: `e:${today}:${empty.join('+')}`, keys: empty.map((id) => `e:${today}:${id}`), kind: 'empty', ids: empty, names: empty.map(name), seen: empty.map((id) => !!(c.online && c.online[id])) });

  // 적기는 했는데 '오늘 꼭'이 없을 때 (하루 한 번)
  const hk = `h:${today}`;
  if (!fired.has(hk) && mine.n && !mine.must) {
    const last = Math.max(...dayItems(todos[uid], now).map((t) => t.createdAt));
    if (now - last > 10 * 60000 || mine.done === mine.n) show.push({ key: hk, kind: 'must' });
  }
  const early = me.end <= 18 * 60 + 30; // 일찍 끝나는 사람은 5시 점검 대신 '끝나기 1시간 전 마무리'
  const fk = `f:${today}`;
  if (!fired.has(fk)) {
    if (early && m >= me.end - 60) { if (mine.n && mine.done < mine.n) show.push({ key: fk, kind: 'wrap', left: mine.n - mine.done, end: me.end }); else skip.push(fk); }
    else if (!early && m >= 17 * 60) { const rows = board(now); if (m < 19 * 60 && rows.some((r) => r.n)) show.push({ key: fk, kind: 'five', rows }); else skip.push(fk); }
  }
  const nk = `n:${today}`;
  if (me.end > 21 * 60 && m >= 21 * 60) {
    const rows = board(now);
    if (!fired.has(nk)) { if (rows.some((r) => r.n)) show.push({ key: nk, kind: 'night', rows, left: mine.n - mine.done }); else skip.push(nk); }
    else if (m >= 21 * 60 + 30 && !fired.has(`${nk}:2`)) { if (mine.n > mine.done && m < 22 * 60 + 30) show.push({ key: `${nk}:2`, kind: 'night2', left: mine.n - mine.done }); else skip.push(`${nk}:2`); }
  }
  // 3일 넘게 끄는 일 (3·7·8일째에 한 번씩, 오후 2시부터 / 시작이 더 늦으면 그때)
  if (m >= Math.max(14 * 60, me.start)) {
    const hits = [];
    for (const id of [uid, ...friends]) for (const t of dragging(todos[id], plans[id], now)) {
      const step = t.days > 10 ? 0 : LATE_STEPS.find((s) => t.days >= s); if (!step) continue;
      const k = `o:${id}:${t.id}:${step}`; if (!fired.has(k)) hits.push({ k, id, name: name(id), text: t.text, days: t.days, todo: t.id, step });
    }
    if (hits.length) { hits.sort((a, b) => b.days - a.days); show.push({ key: hits[0].k, keys: hits.map((h) => h.k), kind: 'late', top: hits[0], more: hits.length - 1 }); }
  }
  // 책: 목표일 하루 전·당일은 본인에게, 지나면 모두에게, 다 읽으면 친구들에게 (한 번에 하나씩)
  for (const b of c.books || []) {
    if (!users[b.uid]) continue;
    const s = bookState(b, now), own = b.uid === uid, base = { kind: 'book', id: b.uid, name: name(b.uid), title: String(b.title || '') };
    const put = (key, what) => { if (!fired.has(key) && !show.some((a) => a.kind === 'book')) show.push({ ...base, key, what }); };
    if (s.k === 'done') { if (!own && now - Number(b.doneAt || 0) < 86400000) put(`b:${b.id}:done:${b.doneAt}`, 'done'); }
    else if (s.k === 'late') { if (s.left >= -3) put(`b:${b.id}:late:${b.goal}`, 'late'); }
    else if (own && s.left <= 1) put(`b:${b.id}:${s.left}:${b.goal}`, s.left ? 'soon' : 'today');
  }
  // 찔렸는데 아직도 안 적음: 30분마다, 하루 3번까지
  const g = c.nudge;
  if (g && g.day === today && !mine.n && g.count < 3 && now - g.at >= 30 * 60000) show.push({ key: `g:${today}:${g.count}`, kind: 'again', name: g.name, count: g.count });
  return { show, skip };
}
