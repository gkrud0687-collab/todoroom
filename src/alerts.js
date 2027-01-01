// 팍팍 알림: 캐릭터 창에서 돈다. 캐릭터를 숨겨도 뜬다. (언제 무엇을 띄울지는 together.js 의 dueAlerts 가 정함)
//   내 캐릭터가 보이면 짧은 알림은 말풍선, 숨겼거나 회사 모드면 오른쪽 위 카드
import { onValue, update, ref } from 'firebase/database';
import { db, el, manifest } from './fb.js';
import { worksOn, dueAlerts, allStamped, stateOf, dayResult, prevWorkday, startOfDay, fmtMin, pastName, dayItems, LATE_STEPS } from './together.js';
import { dayKey } from './time.js';
import * as D from './together-db.js';

const FIRED = 'todoroom.alerts', NUDGE = 'todoroom.nudged';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const SNOOZE = 30 * 60000;

// ctx: { uid, me, stage, play, setIgnore, blocked(), off(), bubbleHost(), newsOpen() }
export function startAlerts(ctx) {
  const { uid } = ctx;
  let carrying = false;
  let store = null, books = [], mail = {}, side = null, bubble = null, started = false;
  const shown = new Map();   // key -> { box, a }
  const mailShown = new Set(), daySaved = {};
  let fired = load(FIRED, {}); // key -> { t: 띄운 때, z?: 이때 다시 }
  const mark = (keys, extra) => { const t = Date.now(); for (const k of keys) fired[k] = { t, ...extra }; for (const [k, v] of Object.entries(fired)) if (t - v.t > 45 * 86400000) delete fired[k]; save(FIRED, fired); };
  const now = () => Date.now();
  const plan = () => store.plans[uid];
  const office = () => !!plan() && plan().place === 'office';
  const face = (id) => { const u = store.users[id]; return u && manifest[u.char] ? manifest[u.char].face : 'assets/ui/app_icon.png'; };
  const sound = (n, friend) => { if (!office()) ctx.play(n, friend ? { fromFriend: true } : undefined); };

  function close(key) { const s = shown.get(key); if (!s) return; shown.delete(key); clearTimeout(s.t); if (bubble === s.box) bubble = null; s.box.remove(); ctx.setIgnore(true); }
  const btn = (label, fn, cls = '') => { const b = el('button', { class: cls, text: label }); b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); return b; };
  // 끝내는 버튼들
  const ok = (a, label = '알겠어') => btn(label, () => { if (a.kind === 'night') mark([`${a.key}:2`]); close(a.key); }, 'grey');
  const later = (a) => btn('이따가', () => { mark([a.key], { z: now() + SNOOZE }); if (a.kind === 'night') mark([`${a.key}:2`]); close(a.key); }, 'grey');
  const write = (a) => btn('지금 적기', () => { window.api.showTodo(); close(a.key); });
  const open = (a, label = '함께 보기', target) => btn(label, () => { if (a.kind === 'night') mark([`${a.key}:2`]); window.api.openTogether(target || null); close(a.key); });
  const rest = (a) => btn('오늘은 쉬어요', async () => { try { await D.setRest(uid, plan(), 0, true); } catch (e) { console.error(e); } close(a.key); }, 'grey');
  const poke = (a, ids, what) => btn('콕 찌르기', async (b) => {
    b.disabled = true; const said = [];
    for (const id of ids) { try { said.push(await D.sendNudge(ctx.me, store, id, what)); } catch (e) { console.error(e); said.push('보내지 못했어요'); } }
    b.textContent = [...new Set(said)].length === 1 ? said[0] : '콕 찔렀어요!'; b.classList.add('said'); setTimeout(() => close(a.key), 2600);
  });

  function put(a, node, { small = false, center = false, ms = 0 } = {}) {
    close(a.key);
    const host = small && !office() && !bubble ? ctx.bubbleHost() : null;
    let box;
    if (host) { box = el('div', { class: 'abub ui' }, ...node); host.append(box); bubble = box; }
    else if (center && !office()) { box = el('div', { class: 'abig ui' }, ...node); ctx.stage.append(box); }
    else {
      if (!side) { side = el('div', { class: 'acards' }); ctx.stage.append(side); }
      box = el('div', { class: 'acard ui' + (office() ? ' quiet' : '') }, ...node); side.append(box);
      while (side.children.length > 3) { const old = [...shown].find(([, s]) => s.box === side.children[0]); if (old) close(old[0]); else side.children[0].remove(); }
    }
    shown.set(a.key, { box, a, t: ms ? setTimeout(() => close(a.key), ms) : 0 });
  }
  const line = (faces, text, red) => el('div', { class: 'al' }, el('span', { class: 'af' }, ...faces.map((id) => el('img', { src: face(id), alt: '' }))), el('b', {}, ...text.split('\n').flatMap((s, i) => (i ? [el('br'), s] : [s])), red ? el('i', { text: red }) : null));
  const btns = (...b) => el('div', { class: 'ab' }, ...b.filter(Boolean));
  const table = (rows, past) => el('div', { class: 'at' }, ...rows.map((r) => el('div', { class: 'ar' },
    el('img', { src: face(r.id), alt: '' }), el('span', { class: 'an', text: r.id === uid ? '나' : r.name }),
    el('span', { class: 'ap' }, el('span', { style: `width:${r.n ? Math.round(r.done / r.n * 100) : 0}%` })),
    r.stamp ? el('img', { class: 'as', src: 'assets/ui/stamp.png', alt: '참 잘했어요' }) : null,
    el('b', { class: r.n ? '' : 'no', text: r.n ? `${r.done}/${r.n}` : r.state === 'before' ? '시작 전' : !r.seen && !past ? '안 들어옴' : '안 적음' }))));

  function show(a) {
    const nm = (id) => (id === uid ? '나' : a.name);
    switch (a.kind) {
      case 'morning': {
        const head = el('div', { class: 'ah', text: a.empty ? '오늘 할 일 적자!' : a.carried ? `못 끝낸 ${a.carried}개, 오늘로 이어 왔어!` : `${pastName(a.day, now())} 결과가 나왔어` });
        const parts = [head];
        if (a.rows.length) parts.push(el('div', { class: 'as1', text: `${pastName(a.day, now())} 결과` }), table(a.rows, true));
        if (a.lateOk) parts.push(el('div', { class: 'as1', text: `${pastName(a.day, now())} 끝낸 게 있으면 오후 2시까지 체크해도 돼` }));
        parts.push(a.empty ? btns(write(a), later(a), rest(a)) : btns(open(a), ok(a)));
        put(a, parts, { small: !a.rows.length }); sound('open'); break;
      }
      case 'empty': {
        const gone = a.names.filter((_, i) => !a.seen[i]);
        put(a, [line(a.ids, `${a.names.join(', ')}\n아직 안 적었대!`), gone.length ? el('div', { class: 'as1', text: `${gone.join(', ')} 오늘 안 들어왔어` }) : null, btns(poke(a, a.ids), ok(a, '닫기'))].filter(Boolean));
        sound('megaphone', true); break;
      }
      case 'must': put(a, [line([uid], '오늘 꼭 할 것 하나 골라야\n도장 받을 수 있어'), btns(btn('고르기', () => { window.api.showTodo(); close(a.key); }), ok(a))], { small: true }); break;
      case 'wrap': put(a, [line([uid], `${fmtMin(a.end)}면 퇴근!\n${a.left}개 남았어`), btns(open(a), ok(a))]); break;
      case 'five': put(a, [el('div', { class: 'ah', text: '벌써 5시! 지금 여기까지' }), table(a.rows), btns(open(a), later(a), ok(a))]); sound('open'); break;
      case 'night': put(a, [el('div', { class: 'ah', text: '밤 9시, 오늘의 결과' }), table(a.rows), a.left > 0 ? el('div', { class: 'as1', text: `나는 ${a.left}개 남았어. 내일 오후 2시까지 체크해도 돼` }) : null, btns(open(a), later(a), ok(a))].filter(Boolean), { center: true }); sound('tada'); break;
      case 'night2': put(a, [line([uid], `아직 ${a.left}개 남았어!\n조금만 더 하자`), btns(open(a), ok(a))], { small: true }); sound('open'); break;
      case 'late': {
        const mine = a.top.id === uid, hideText = office();
        const more = a.more ? `\n말고도 ${a.more}개 더` : '';
        put(a, [line([a.top.id], hideText ? (mine ? '밀린 일이 있어' : `${a.top.name} 밀린 일이 있대`) : `${mine ? '내' : a.top.name} ‘${a.top.text}’${more}\n`, hideText ? '' : a.top.step === 8 ? '7일이 지나서 못 한 일로 박제됐어' : a.top.step === 7 ? '7일째! 내일이면 못 한 일로 박제' : `${a.top.days}일째 못 끝내는 중`),
          btns(mine ? open(a, a.top.step === 8 ? '보기' : '정리하기', { owner: uid, id: a.top.todo }) : a.top.step === 8 ? null : poke(a, [a.top.id], a.top.text), mine ? null : open(a, '한마디 하기', { owner: a.top.id, id: a.top.todo }), ok(a, '닫기'))]);
        sound('megaphone', true); break;
      }
      case 'again': {
        const n = load(NUDGE, null); if (n) save(NUDGE, { ...n, at: now(), count: n.count + 1 });
        put(a, [line([uid], `${a.name}한테 찔렸는데\n아직도 안 적었어!`), btns(write(a), rest(a))], { small: true }); sound('poke'); break;
      }
      case 'friend': put(a, [el('div', { class: 'al' }, el('span', { class: 'af' }, el('img', { src: face(a.id), alt: '' })), el('b', {}, `${nm(a.id)}${a.late ? ` ${pastName(a.ts, now())} 것도` : ' 오늘 할 일'}`, el('br'), '다 했대!'), el('img', { class: 'asm', src: 'assets/ui/stamp.png', alt: '참 잘했어요' })),
        a.late ? null : btns(btn('수고했어!', (b) => { b.disabled = true; D.cheerLast(ctx.me, a.id, store.todos[a.id] || {}, '수고했어!').catch(console.error); close(a.key); }), ok(a, '닫기'))].filter(Boolean), { ms: 20000 }); sound('complete', true); break;
      case 'mine': case 'all': {
        const all = a.kind === 'all';
        if (office()) { put(a, [el('div', { class: 'al' }, el('img', { class: 'asm', src: `assets/ui/${all ? 'stamp_all' : 'stamp'}.png`, alt: '' }), el('b', { text: all ? `${a.late ? `${pastName(a.ts, now())} 할 일` : '오늘'} 모두 다 했어!` : '참 잘했어요!' })), btns(ok(a))], { ms: all ? 0 : 20000 }); break; }
        close(a.key);
        const box = el('div', { class: 'abang ui' + (all ? ' all' : ''), title: '누르면 닫혀요' }, el('img', { src: `assets/ui/${all ? 'stamp_all' : 'stamp_big'}.png`, alt: all ? '우리 모두 참 잘했어요' : '참 잘했어요' }));
        box.addEventListener('click', () => close(a.key)); ctx.stage.append(box);
        shown.set(a.key, { box, a, t: setTimeout(() => close(a.key), all ? 60000 : 5000) }); sound(all ? 'tada' : 'complete'); break;
      }
      case 'book': {
        const mine = a.id === uid, t = `‘${a.title}’`;
        const text = { soon: `${t}\n내일까지 다 읽기로 했어`, today: `${t}\n오늘까지 다 읽기로 했어!`, late: `${mine ? '' : `${a.name} `}${t}\n`, done: `${a.name} ${t}\n다 읽었대!` }[a.what];
        put(a, [line([a.id], text, a.what === 'late' ? '목표일까지 못 읽었어' : ''), btns(open(a, '독서 기록', { tab: 'log' }), ok(a, '닫기'))]); sound(a.what === 'done' ? 'complete' : 'open', !mine); break;
      }
      case 'plan': put(a, [line([uid], '몇 시부터 몇 시까지 쓰는지\n알려 주면 알림이 시작돼'), btns(btn('정하기', () => { window.api.openNews('plan'); close(a.key); }), ok(a, '나중에'))]); break;
      default: break;
    }
    try { window.api.log('alert', `${a.kind} (${a.key})`); } catch {}
  }
  // 할 일이 끝나서 필요 없어진 알림은 스스로 닫힌다
  function tidy() {
    const today = dayKey(now()), mine = dayResult(store.todos[uid], plan(), now()), st = stateOf(plan(), now());
    for (const [key, { a }] of [...shown]) {
      const wrote = mine.n > 0;
      if ((a.kind === 'again' || a.kind === 'nudge' || (a.kind === 'morning' && a.empty && !a.rows.length)) && (wrote && !a.what)) close(key);
      else if (a.kind === 'must' && mine.must) close(key);
      else if (a.kind === 'empty' && a.ids.every((id) => dayItems(store.todos[id], now()).length)) close(key);
      else if ((a.kind === 'wrap' || a.kind === 'night2') && mine.n === mine.done) close(key);
      else if (a.kind === 'book' && a.what !== 'done') { const b = books.find((v) => a.key.startsWith(`b:${v.id}:`)); if (!b || b.done) close(key); }
      else if (a.kind === 'late') { const t = (store.todos[a.top.id] || {})[a.top.todo]; if (!t || t.done || t.quit) close(key); }
      else if (a.day0 && a.day0 !== today && a.kind !== 'talk') close(key);
      else if (st === 'rest' && ['morning', 'again', 'empty', 'must', 'late'].includes(a.kind)) close(key);
    }
  }
  function mails(ready) {
    const p = plan(), st = stateOf(p, now());
    for (const [id, m] of Object.entries(mail)) {
      if (!m || m.read || m.from === uid || mailShown.has(id) || !['nudge', 'talk', 'party'].includes(m.type)) continue;
      if (!ready || !p || (m.type === 'nudge' && st !== 'on') || (office() && st !== 'on')) continue; // 퇴근했으면 다음에 켤 때
      mailShown.add(id); update(ref(db, `mail/${uid}/${id}`), { read: true }).catch(() => {});
      const who = m.name || '친구', a = { key: 'mail:' + id, kind: m.type, what: m.todoText || '', day0: dayKey(now()) };
      if (m.type === 'party') { put(a, [line([m.from], `${who}, 낙서장에 썼어!\n‘${m.text || ''}’`), btns(open(a, '낙서장 보기', { tab: 'board' }), ok(a, '닫기'))]); sound('open', true); continue; }
      if (m.type === 'talk') { put(a, [line([m.from], `${who}: ${String(m.text || '').slice(0, 80)}`), office() ? null : el('div', { class: 'as1', text: `‘${m.todoText || ''}’에 남긴 코멘트` }), btns(open(a), ok(a, '닫기'))].filter(Boolean)); sound('open', true); continue; }
      const wrote = dayResult(store.todos[uid], p, now()).n > 0;
      if (!m.todoText && wrote) continue;
      if (!wrote) { const g = load(NUDGE, null), day = dayKey(now()); save(NUDGE, { day, at: now(), count: g && g.day === day ? g.count : 1, name: who }); }
      put(a, [line([m.from], m.todoText ? (office() ? `${who} 콕!\n밀린 일이 있어` : `${who} 콕!\n‘${m.todoText}’ 언제 해?`) : `${who} 콕!\n할 일 적어!`), m.todoText ? btns(open(a, '정리하기'), ok(a)) : btns(write(a), rest(a))], { small: true }); sound('poke', true);
    }
  }
  function record() { // 날마다 결과 남기기 (2차 달력용)
    const p = plan();
    for (const ts of [now(), prevWorkday(p, now())]) {
      if (startOfDay(ts) < startOfDay(p.since)) continue;
      const all = allStamped(store.users, store.plans, store.todos, ts), r = { ...dayResult(store.todos[uid], p, ts), all }, v = `${r.n}/${r.done}/${r.stamp}/${all}`, k = dayKey(ts);
      if ((r.n || daySaved[k]) && daySaved[k] !== v) { daySaved[k] = v; D.saveDay(uid, ts, r).catch(() => {}); }
    }
  }
  function tick() {
    if (!store || !store.ready || store.denied) return;
    const p = plan(), blocked = ctx.blocked();
    // 못 끝낸 일 이어 오기: 알림을 꺼 두었거나 방해 금지여도 한다 (다른 컴퓨터에서 쓰는 중일 때만 그쪽에 맡긴다)
    if (p && !ctx.yielded() && !carrying && p.carried !== dayKey(now()) && worksOn(p, now())) {
      carrying = true; D.carryOver(uid, store, now()).then((n) => { if (n) window.api.log('carry', `못 끝낸 일 ${n}개를 오늘로 이어 옴`); carrying = false; soon(); }).catch((e) => { console.error(e); setTimeout(() => { carrying = false; }, 60000); });
    }
    if (carrying && !ctx.off()) return;
    if (ctx.off()) { for (const k of [...shown.keys()]) close(k); return; }
    if (!p) {
      const key = `q:${dayKey(now())}`;
      if (!blocked && !fired[key] && ctx.newsSeen() && started) { mark([key]); show({ key, kind: 'plan' }); }
      return;
    }
    for (const [k, s] of [...shown]) if (s.a.kind === 'plan') close(k);
    record(); tidy();
    if (blocked) return; // 방해 금지·집중·자리 비움·다른 컴퓨터: 표시하지 않고 두면, 끝난 뒤에 한 번 뜬다
    mails(true);
    let z = false; for (const [k, v] of Object.entries(fired)) if (v.z && v.z <= now()) { delete fired[k]; z = true; } if (z) save(FIRED, fired);
    const { show: list, skip } = dueAlerts({ now: now(), uid, users: store.users, plans: store.plans, todos: store.todos, online: store.online, books, fired: new Set(Object.keys(fired)), nudge: load(NUDGE, null) });
    if (skip.length) mark(skip);
    for (const a of list) { mark([a.key, ...(a.keys || []), ...(a.kind === 'late' ? lowerSteps(a.keys) : [])]); show({ ...a, day0: dayKey(now()) }); }
  }
  // 7일째를 알렸으면 3일째 것은 지나간 것으로
  const lowerSteps = (keys) => keys.flatMap((k) => { const i = k.lastIndexOf(':'), s = Number(k.slice(i + 1)); return LATE_STEPS.filter((x) => x < s).map((x) => k.slice(0, i + 1) + x); });
  let q = 0; const soon = () => { clearTimeout(q); q = setTimeout(tick, 400); };
  store = D.watchTogether((s) => { store = s; soon(); });
  onValue(ref(db, 'together/books'), (s) => { books = Object.entries(s.val() || {}).filter(([, b]) => b && b.uid && b.goal).map(([id, b]) => ({ id, ...b })); soon(); }, () => {});
  setTimeout(() => { started = true; soon(); D.cleanTalk(uid).catch(() => {}); }, 60000);
  setInterval(tick, 20000);
  return { setMail(m) { mail = m; soon(); }, tick, soon, debug: { show, shown, close, get store() { return store; }, set started(v) { started = v; }, clear() { fired = {}; save(FIRED, fired); save(NUDGE, null); } } };
}
