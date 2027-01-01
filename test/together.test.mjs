import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/together.js';
import { dayKey } from '../src/time.js';
const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime(); // 2027-01-04 는 월요일
const home = (x = {}) => T.cleanPlan({ ...T.DEFAULT_PLANS.home, since: at(1, 9), ...x });
const office = (x = {}) => T.cleanPlan({ ...T.DEFAULT_PLANS.office, since: at(1, 9), ...x });
const users = { c: { name: '고양이' }, h: { name: '햄스터' }, s: { name: '다람쥐' }, d: { name: '오리' } };
const plans = { c: home(), h: home(), s: office(), d: office() };
const td = (d, h, x = {}) => ({ text: '일', done: false, createdAt: at(d, h), ...x });
const ok = (d, h, h2, x = {}) => td(d, h, { done: true, doneAt: at(d, h2), ...x });
const run = (now, todos, fired = [], x = {}) => T.dueAlerts({ now, uid: 'c', users, plans, todos, online: {}, fired: new Set(fired), ...x });
const kinds = (r) => r.show.map((a) => a.kind);

test('도장은 오늘 꼭 + 전부 끝내야', () => {
  const p = plans.c;
  assert.equal(T.dayResult({ a: ok(4, 11, 12) }, p, at(4, 13)).stamp, false);
  assert.equal(T.dayResult({ a: ok(4, 11, 12, { must: true }) }, p, at(4, 13)).stamp, true);
  assert.equal(T.dayResult({ a: ok(4, 11, 12, { must: true }), b: td(4, 12) }, p, at(4, 13)).stamp, false);
  assert.equal(T.dayResult({}, p, at(4, 13)).stamp, false);
});
test('어제 것은 다음 날 오후 2시까지, 금요일 것은 회사원이면 월요일 2시까지', () => {
  const late = (d, h) => ({ a: td(8, 11, { must: true, done: true, doneAt: at(d, h) }) }); // 8일 = 금요일
  assert.equal(T.dayResult(late(9, 13), plans.c, at(8, 12)).stamp, true);
  assert.equal(T.dayResult(late(9, 15), plans.c, at(8, 12)).stamp, false);
  assert.equal(T.dayResult(late(11, 13), plans.s, at(8, 12)).stamp, true);
  assert.equal(T.dayResult(late(11, 15), plans.s, at(8, 12)).stamp, false);
});
test('날짜를 바꿔도 원래 날 도장은 못 받고 며칠째는 이어진다', () => {
  const t = td(4, 11, { must: true }); const p = T.movePatch(t, 0, at(6, 12));
  const b = { ...t, ...p, moved: { [dayKey(at(4, 11))]: true } };
  assert.equal(T.dayResult({ a: b, x: ok(4, 11, 12, { must: true }) }, plans.c, at(4, 12)).stamp, false);
  assert.equal(dayKey(b.createdAt), dayKey(at(6, 0)));
  assert.equal(T.lateItems({ a: b }, plans.c, at(8, 12))[0].days, 4);
  assert.equal(dayKey(T.movePatch(t, 1, at(6, 23)).createdAt), dayKey(at(7, 1)));
});
test('시작하기 전 옛날 할 일은 밀린 일로 세지 않는다', () => {
  const p = home({ since: at(4, 11) });
  assert.equal(T.lateItems({ a: td(2, 11), b: td(4, 9) }, p, at(6, 12)).length, 1);
});
test('쉬는 날·퇴근·업데이트 전', () => {
  assert.equal(T.stateOf(plans.s, at(9, 12)), 'rest');
  assert.equal(T.stateOf(plans.s, at(4, 19)), 'after');
  assert.equal(T.stateOf(null, at(4, 12)), 'new');
  assert.equal(T.stateOf(office({ rests: { [dayKey(at(4, 1))]: true } }), at(4, 12)), 'rest');
});
test('11시에 시작하는 사람은 12시까지 안 적었다고 하지 않는다', () => {
  const v = (now) => T.dueAlerts({ now, uid: 's', users, plans, todos: { s: { a: td(4, 9) }, d: { a: td(4, 9) } }, online: {}, fired: new Set([`m:${dayKey(now)}`, `h:${dayKey(now)}`]) });
  assert.deepEqual(kinds(v(at(4, 11, 30))), []);
  assert.deepEqual(v(at(4, 12, 1)).show[0].ids, ['c', 'h']);
});
test('시작 시간 전에는 조용, 시작하면 아침 알림', () => {
  assert.deepEqual(kinds(run(at(4, 10), {})), []);
  assert.deepEqual(kinds(run(at(4, 11), {})), ['morning']);
});
test('주말에 회사원 이름을 부르지 않고 특별 도장은 나온 사람끼리', () => {
  const r = run(at(9, 13), { c: { a: ok(9, 11, 12, { must: true }) }, h: {} }, ['m:2027-01-09']);
  assert.deepEqual(r.show.find((a) => a.kind === 'empty').ids, ['h']);
  assert.equal(T.allStamped(users, plans, { c: { a: ok(9, 11, 12, { must: true }) }, h: { a: ok(9, 11, 12, { must: true }) } }, at(9, 13)), true);
});
test('회사원은 5시에 마무리 알림, 9시 결과 없음', () => {
  const f = (now) => T.dueAlerts({ now, uid: 's', users, plans, todos: { s: { a: td(4, 9, { must: true }) }, c: { a: td(4, 11) }, h: { a: td(4, 11) }, d: { a: td(4, 9) } }, online: {}, fired: new Set(['m:2027-01-04']) });
  assert.deepEqual(kinds(f(at(4, 17, 1))), ['wrap']);
  assert.deepEqual(kinds(f(at(4, 21, 1))), []);
});
test('밤까지 쓰는 사람: 5시 점검, 9시 결과, 9시 반 한 번 더', () => {
  const t = { c: { a: td(4, 11, { must: true }) }, h: { a: td(4, 11) }, s: { a: td(4, 9) }, d: { a: td(4, 9) } }, m = 'm:2027-01-04';
  assert.deepEqual(kinds(run(at(4, 17, 1), t, [m])), ['five']);
  const n = run(at(4, 21, 1), t, [m, 'f:2027-01-04']);
  assert.deepEqual(kinds(n), ['night']); assert.equal(n.show[0].rows.find((r) => r.id === 's').state, 'after');
  assert.deepEqual(kinds(run(at(4, 21, 31), t, [m, 'f:2027-01-04', 'n:2027-01-04'])), ['night2']);
  assert.deepEqual(kinds(run(at(4, 21, 31), t, [m, 'f:2027-01-04', 'n:2027-01-04', 'n:2027-01-04:2'])), []);
});
test('늦게 켜면 5시 점검은 건너뛴다', () => {
  const r = run(at(4, 20), { c: { a: td(4, 11, { must: true }) }, h: { a: td(4, 11) }, s: { a: td(4, 9) }, d: { a: td(4, 9) } }, ['m:2027-01-04']);
  assert.deepEqual(kinds(r), []); assert.ok(r.skip.includes('f:2027-01-04'));
});
test('친구가 막 끝내면 도장, 오래전 일은 조용히 넘김', () => {
  const t = { c: { a: td(4, 11, { must: true }) }, h: { a: ok(4, 11, 13, { must: true }) }, s: { a: td(4, 9) }, d: { a: td(4, 9) } };
  assert.deepEqual(kinds(run(at(4, 13, 5), t, ['m:2027-01-04'])), ['friend']);
  assert.deepEqual(kinds(run(at(4, 15), t, ['m:2027-01-04'])), []);
});
test('어제 결과를 못 봤으면 아침에, 봤으면 안 뜸', () => {
  const t = { c: { a: td(4, 11), b: td(5, 11, { must: true }) }, h: { a: td(4, 11), b: td(5, 11) }, s: { b: td(5, 9) }, d: { b: td(5, 9) } };
  const a = run(at(5, 11, 1), t).show[0]; assert.equal(a.kind, 'morning'); assert.equal(a.rows.length, 4); assert.equal(a.lateOk, true);
  assert.deepEqual(kinds(run(at(5, 11, 1), t, ['n:2027-01-04'])), []);
});
test('밀린 일은 3일째, 7일째에 한 번씩', () => {
  const t = { c: { b: td(8, 11, { must: true }) }, h: { a: td(4, 11), b: td(8, 11) }, s: { b: td(8, 9) }, d: { b: td(8, 9) } };
  const r = run(at(8, 14, 1), t, ['m:2027-01-08']); assert.equal(r.show[0].kind, 'late'); assert.equal(r.show[0].top.days, 4);
  assert.deepEqual(kinds(run(at(8, 14, 5), t, ['m:2027-01-08', 'o:h:a:3'])), []);
});
test('찌르기 뒤 30분마다 하루 3번', () => {
  const n = (count, min) => kinds(run(at(4, 13, min), { h: { a: td(4, 11) }, s: { a: td(4, 9) }, d: { a: td(4, 9) } }, ['m:2027-01-04'], { nudge: { day: '2027-01-04', at: at(4, 13), count, name: '햄스터' } }));
  assert.deepEqual(n(1, 10), []); assert.deepEqual(n(1, 31), ['again']); assert.deepEqual(n(3, 31), []);
});
test('오늘 꼭이 없으면 한 번 알려줌', () => {
  const t = { c: { a: td(4, 11) }, h: { a: td(4, 11) }, s: { a: td(4, 9) }, d: { a: td(4, 9) } };
  assert.deepEqual(kinds(run(at(4, 11, 5), t, ['m:2027-01-04'])), []);
  assert.deepEqual(kinds(run(at(4, 11, 11), t, ['m:2027-01-04'])), ['must']);
});
test('내 시간이 없으면 아무것도 안 뜸', () => {
  assert.deepEqual(T.dueAlerts({ now: at(4, 12), uid: 'c', users, plans: {}, todos: {}, fired: new Set() }).show, []);
});
test('책: 목표 하루 전은 본인만, 지나면 모두, 완독은 친구에게', () => {
  const m = ['m:2027-01-05', 'n:2027-01-04', 'h:2027-01-05', 'f:2027-01-05'], t = { c: { a: td(5, 11, { must: true }) }, h: { a: td(5, 11) }, s: { a: td(5, 9) }, d: { a: td(5, 9) } };
  const b = (x) => run(at(5, 13), t, m, { books: [{ id: 'b', title: '책', start: '2027-01-01', goal: '2027-01-06', ...x }] }).show.map((a) => a.what);
  assert.deepEqual(b({ uid: 'c' }), ['soon']); assert.deepEqual(b({ uid: 'h' }), []);
  assert.deepEqual(b({ uid: 'h', goal: '2027-01-04' }), ['late']); assert.deepEqual(b({ uid: 'h', goal: '2026-12-20' }), []);
  assert.deepEqual(b({ uid: 'h', done: '2027-01-05', doneAt: at(5, 12) }), ['done']); assert.deepEqual(b({ uid: 'c', done: '2027-01-05', doneAt: at(5, 12) }), []);
});
test('이번 주 운동한 날 수', () => {
  const l = [{ uid: 'c', date: '2027-01-03' }, { uid: 'c', date: '2027-01-05' }, { uid: 'c', date: '2027-01-05' }, { uid: 'c', date: '2027-01-02' }, { uid: 'h', date: '2027-01-05' }];
  assert.equal(T.weekCount(l, 'c', at(6, 12)), 2);
});
test('코멘트 날짜는 모두 날짜로만', () => {
  const now = at(5, 0, 30);
  assert.equal(T.whenText(at(5, 0, 5), now), '1.5'); assert.equal(T.whenText(at(4, 23, 50), now), '1.4');
  assert.equal(T.whenText(at(3, 9), now), '1.3'); assert.equal(T.whenText(new Date(2026, 11, 30, 9).getTime(), now), '26.12.30');
});
const moved = (t, now) => { const p = T.movePatch(t, 0, now), o = { ...t, moved: { ...(t.moved || {}) } }; for (const [k, v] of Object.entries(p)) if (k.startsWith('moved/')) o.moved[k.slice(6)] = v; else if (v === null) delete o[k]; else o[k] = v; return o; };
test('못 끝낸 일: 7일째까지 오래된 것부터, 5개까지만 이어진다', () => {
  const t = { a: td(4, 11), b: td(5, 11), c: td(3, 11), x: ok(5, 11, 12), q: td(5, 12, { quit: at(5, 13) }), n: td(6, 9) };
  assert.deepEqual(T.carryList(t, plans.c, at(6, 11)).map((i) => i.id), ['c', 'a', 'b']);
  assert.deepEqual(T.carryList(t, plans.c, at(6, 11), 3).map((i) => i.id), ['c', 'a']);
  assert.deepEqual(T.carryList(t, home({ carried: '2027-01-06' }), at(6, 11)), []);
  assert.deepEqual(T.carryList({ a: td(4, 11) }, plans.c, at(11, 11)).length, 1); // 7일째
  assert.deepEqual(T.carryList({ a: td(4, 11) }, plans.c, at(12, 11)), []);       // 8일째
  assert.equal(T.lateItems({ a: td(4, 11) }, plans.c, at(12, 11))[0].old, true);
  assert.deepEqual(T.carryList({ a: td(8, 11) }, plans.s, at(9, 11)), []);        // 회사원 토요일
});
test('이어 온 일을 오후 2시 전에 끝내면 어제 도장도 인정, 지나면 오늘 것만', () => {
  const y = { a: moved(td(4, 11, { must: true }), at(5, 0, 1)), b: ok(4, 11, 12) };
  assert.equal(T.dayResult(y, plans.c, at(4, 12)).stamp, false); assert.equal(T.dayResult(y, plans.c, at(4, 12)).must, true);
  const d = (h) => ({ ...y, a: { ...y.a, done: true, doneAt: at(5, h) } });
  assert.equal(T.dayResult(d(13), plans.c, at(4, 12)).stamp, true); assert.equal(T.dayResult(d(15), plans.c, at(4, 12)).stamp, false);
  assert.equal(T.dayResult(d(15), plans.c, at(5, 12)).done, 1); assert.equal(y.a.must, undefined);
});
test('이어 온 일도 3일째·7일째·8일째에 알린다, 10일이 지난 것은 조용', () => {
  let a = td(1, 11); for (const d of [2, 3, 4]) a = moved(a, at(d, 11));
  const g = (day, item) => run(at(day, 14, 1), { c: { a: item, m: td(day, 11, { must: true }) }, h: { a: td(day, 11) }, s: { a: td(day, 9) }, d: { a: td(day, 9) } }, [`m:${dayKey(at(day, 1))}`, `n:${dayKey(at(day - 1, 1))}`]).show.filter((x) => x.kind === 'late').map((x) => x.top.step);
  assert.deepEqual(g(4, a), [3]); for (const d of [5, 6, 7, 8]) a = moved(a, at(d, 11));
  assert.deepEqual(g(8, a), [7]); assert.deepEqual(g(9, a), [8]); assert.deepEqual(g(13, a), []);
});
test('이어 온 일을 그만두면 오늘 목록에서 빠지고 원래 날에는 남는다', () => {
  const a = { ...moved(td(4, 11), at(5, 11)), quit: at(5, 13) };
  assert.equal(T.dayItems({ a }, at(5, 14)).length, 0); assert.equal(T.dayItems({ a }, at(4, 14)).length, 1);
});
