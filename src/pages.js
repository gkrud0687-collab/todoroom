// 함께 보기 창의 달력 / 운동·독서 / 낙서장 탭
import { el } from './fb.js';
import { dayKey } from './time.js';
import { dayResult, daysBetween, startOfDay, bookState, weekCount, weekDays } from './together.js';
import { setPill } from './together-db.js';
import * as P from './pages-db.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const keyTs = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const md = (k) => { const [, m, d] = k.split('-').map(Number); return `${m}.${d}`; };
const WHITE = '#f1efe6', CHALK = [WHITE, '#f3a6c8', '#f0d878', '#8dbbe8'], LETTER = ['#f3a6c8', '#f0d878', '#8dbbe8', '#a5d6a0', '#f0a27c', '#c5a3e6'];

// c = { uid(), me(), store(), ids(), face(id), name(id), say(t), fail(e), play(n), quiet() }
export function initPages(c) {
  let x = null, tab = 'today', who = 'all', day = dayKey(Date.now()), month = null;
  const now = () => Date.now();
  const run = async (f, input) => { const keep = input && input.value; try { const r = await f(); if (typeof r === 'string') c.say(r); } catch (e) { if (input) input.value = keep; c.fail(e); } };
  const x1 = (title, fn) => { const b = el('button', { class: 'xx', text: '×', title }); b.addEventListener('click', (e) => { e.stopPropagation(); if (b.dataset.sure) run(fn); else { b.dataset.sure = 1; b.textContent = '지울까?'; b.classList.add('sure'); setTimeout(() => { delete b.dataset.sure; b.textContent = '×'; b.classList.remove('sure'); }, 3000); } }); return b; };
  const onEnter = (inp, f) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) f(); });
  const faceImg = (id, cls = '') => el('img', { class: cls, src: c.face(id), alt: c.name(id), title: c.name(id) });

  // ---------- 달력 ----------
  const thisMonth = () => { const d = new Date(now()); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
  // 도장: 할 일이 아직 있으면 지금 계산하고, 지워진 옛날 것은 남겨 둔 기록을 본다
  function stampsOn(k) {
    const s = c.store(), ts = keyTs(k), rec = x.days[k] || {};
    return c.ids().filter((id) => (rec[id] && rec[id].stamp) || (s.plans[id] && now() - ts < 16 * 86400000 && startOfDay(ts) >= startOfDay(s.plans[id].since) && dayResult(s.todos[id], s.plans[id], ts).stamp));
  }
  const seen = (e) => (who === 'all' ? true : who === 'due' ? !!e.due : e.uid === who);
  function drawCal() {
    if (month == null) month = thisMonth();
    const d0 = new Date(month), y = d0.getFullYear(), m = d0.getMonth(), today = dayKey(now());
    $('#calName').textContent = `${y === new Date(now()).getFullYear() ? '' : `${y}년 `}${m + 1}월`;
    const f = $('#calWho'); f.textContent = '';
    for (const [k, label] of [['all', '모두'], ...c.ids().map((id) => [id, c.name(id)]), ['due', '마감만']]) { const b = el('button', { class: 'lt' + (who === k ? ' on' : ''), text: label }); b.addEventListener('click', () => { who = k; drawCal(); }); f.append(b); }
    const grid = $('#calGrid'); grid.textContent = '';
    const lead = d0.getDay(), last = new Date(y, m + 1, 0).getDate(), rows = Math.ceil((lead + last) / 7), count = {};
    grid.style.gridTemplateRows = `repeat(${rows},minmax(0,1fr))`;
    const max = rows > 5 ? 2 : 3;
    for (let i = 0; i < rows * 7; i++) {
      const n = i - lead + 1; if (n < 1 || n > last) { grid.append(el('span')); continue; }
      const k = dayKey(new Date(y, m, n).getTime()), st = stampsOn(k); for (const id of st) count[id] = (count[id] || 0) + 1;
      const ev = x.cal.filter((e) => e.date === k && seen(e)).sort((a, b) => !!b.due - !!a.due || a.ts - b.ts), cut = ev.length > max ? max - 1 : max;
      const all = !!(x.days[k] && Object.values(x.days[k]).some((r) => r.all));
      const marks = who === 'all' ? (all ? [el('img', { class: 'sa', src: 'assets/ui/stamp_all.png', alt: '모두 도장', title: '모두 참 잘했어요!' })] : st.map((id) => el('span', { class: 'sf', title: `${c.name(id)} 도장` }, faceImg(id)))) : st.includes(who) ? [el('img', { class: 'sa', src: 'assets/ui/stamp.png', alt: '도장' })] : [];
      const cell = el('button', { class: 'day' + (k === today ? ' now' : '') + (k === day ? ' sel' : '') }, el('span', { class: 'dn' + (i % 7 === 0 ? ' sun' : '') }, String(n), el('span', { class: 'ms' }, ...marks)),
        ...ev.slice(0, cut).map((e) => el('span', { class: 'ev' + (e.due ? ' dl' : ''), title: `${c.name(e.uid)}: ${e.text}` }, faceImg(e.uid), el('i', { text: e.text }))), ev.length > max ? el('span', { class: 'more', text: `+${ev.length - cut}개 더` }) : null);
      cell.addEventListener('click', () => { day = k; drawCal(); }); grid.append(cell);
    }
    const sum = $('#calSum'); sum.textContent = '';
    for (const id of c.ids()) sum.append(el('span', { title: `${c.name(id)} 이번 달 도장` }, faceImg(id), el('b', { text: String(count[id] || 0) })));
    // 고른 날
    const wd = new Date(keyTs(day)).toLocaleDateString('ko-KR', { weekday: 'short' });
    $('#dayName').textContent = `${md(day)} (${wd})`;
    const box = $('#dayList'), ev = x.cal.filter((e) => e.date === day).sort((a, b) => !!b.due - !!a.due || a.ts - b.ts); box.textContent = '';
    if (!ev.length) box.append(el('div', { class: 'emp', text: '아직 일정이 없어요' }));
    for (const e of ev) box.append(el('div', { class: 'dr' }, faceImg(e.uid), el('span', { text: e.text }), e.due ? el('em', { text: '마감' }) : null, e.uid === c.uid() ? x1('지우기', () => P.del(`cal/${e.id}`)) : null));
  }
  function buildCal() {
    const mv = (n) => { const d = new Date(month); month = new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); drawCal(); };
    $('#calPrev').addEventListener('click', () => mv(-1)); $('#calNext').addEventListener('click', () => mv(1));
    $('#calName').addEventListener('click', () => { month = thisMonth(); day = dayKey(now()); drawCal(); });
    const go = () => { const i = $('#calIn'), v = i.value.trim(); if (!v) return i.focus(); const due = $('#calDue').checked; i.value = ''; $('#calDue').checked = false; const keep = v; run(async () => { try { await P.addCal(c.uid(), day, v, due); } catch (e) { i.value = keep; $('#calDue').checked = due; throw e; } }); };
    $('#calGo').addEventListener('click', go); onEnter($('#calIn'), go);
  }

  // ---------- 운동·독서 ----------
  const ago = (k) => { const n = daysBetween(keyTs(k), now()); return n === 0 ? '오늘' : n === 1 ? '어제' : md(k); };
  function drawPills() {
    const box = $('#plList'), today = dayKey(now()), days = weekDays(now()); box.textContent = '';
    for (const id of c.ids()) {
      const plan = c.store().plans[id], got = (plan && plan.pills) || {}, mine = id === c.uid(), ate = !!got[today];
      const flip = (k) => () => run(async () => { if (!plan) return '‘내 시간 정하기’를 먼저 해 주세요'; await setPill(id, plan, k, !got[k], now()); if (!got[k] && k === today && !c.quiet()) c.play('complete'); });
      const dots = days.map((k, i) => { const n = el(mine && k <= today ? 'button' : 'span', { class: 'pd' + (got[k] ? ' on' : '') + (k === today ? ' now' : ''), title: `${'일월화수목금토'[i]}요일${got[k] ? ' 먹음' : ''}` }); if (mine && k <= today) n.addEventListener('click', flip(k)); return n; });
      const st = mine ? el('button', { class: 'pb' + (ate ? ' on' : ''), title: ate ? '누르면 취소돼요' : '' , text: ate ? '먹었어!' : '먹었어?' }) : el('span', { class: 'ps' + (ate ? ' on' : ''), text: ate ? '먹음' : '아직' });
      if (mine) st.addEventListener('click', flip(today));
      box.append(el('div', { class: 'pc' }, faceImg(id), el('span', { class: 'pn' }, el('b', { text: c.name(id) })), st, el('span', { class: 'pw' }, ...dots)));
    }
  }
  function drawLog() {
    drawPills();
    const wk = $('#spWeek'); wk.textContent = '';
    for (const id of c.ids()) wk.append(el('span', { title: `${c.name(id)} 이번 주 운동한 날` }, faceImg(id), el('b', { text: `${weekCount(x.sport, id, now())}일` })));
    const s = $('#spList'); s.textContent = '';
    const sp = [...x.sport].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts).slice(0, 60);
    if (!sp.length) s.append(el('div', { class: 'emp', text: '아직 기록이 없어요. 첫 운동을 적어 보세요' }));
    for (const r of sp) s.append(el('div', { class: 'gr' }, faceImg(r.uid), el('span', { class: 'ga', text: r.text }), el('b', { text: r.amount || '' }), el('span', { class: 'gd', text: ago(r.date) }), r.uid === c.uid() ? x1('지우기', () => P.del(`sport/${r.id}`)) : el('span', { class: 'xx' })));
    const b = $('#bkList'); b.textContent = '';
    const rank = { late: 0, read: 1, done: 2 };
    const bk = x.books.map((r) => ({ r, s: bookState(r, now()) })).sort((a, z) => rank[a.s.k] - rank[z.s.k] || (a.s.k === 'done' ? String(z.r.done).localeCompare(a.r.done) : a.r.goal.localeCompare(z.r.goal)));
    if (!bk.length) b.append(el('div', { class: 'emp', text: '아직 책이 없어요. 읽을 책을 정해 보세요' }));
    for (const { r, s: st } of bk) {
      const mine = r.uid === c.uid();
      let act = null;
      if (mine && st.k !== 'done') { act = el('button', { class: 'act', text: '다 읽었어' }); act.addEventListener('click', () => run(async () => { await P.setBook(r.id, { done: dayKey(now()), doneAt: now() }); if (!c.quiet()) c.play('complete'); })); }
      else if (mine) { act = el('button', { class: 'act w', text: '아직이야' }); act.addEventListener('click', () => run(() => P.setBook(r.id, { done: null, doneAt: null }))); }
      b.append(el('div', { class: 'gr bk' }, faceImg(r.uid), el('span', { class: 'ga' }, el('b', { text: r.title, title: r.title }), el('small', { text: st.k === 'done' ? `${md(r.start)} 시작, ${md(r.done)} 완독` : `${md(r.start)} 시작, ${md(r.goal)}까지` })), el('em', { class: st.k, text: st.t }), act, mine ? x1('지우기', () => P.del(`books/${r.id}`)) : null));
    }
  }
  function buildLog() {
    const goS = () => { const a = $('#spIn'), n = $('#spAm'), v = a.value.trim(), w = n.value.trim(); if (!v) return a.focus(); const dt = $('#spDate').value || dayKey(now()); if (dt > dayKey(now())) return c.say('운동한 날은 오늘까지만 고를 수 있어요'); a.value = n.value = ''; run(async () => { try { await P.addSport(c.uid(), dt, v, w); $('#spDate').value = dayKey(now()); } catch (e) { a.value = v; n.value = w; throw e; } }); };
    $('#spGo').addEventListener('click', goS); onEnter($('#spIn'), goS); onEnter($('#spAm'), goS);
    const goB = () => { const a = $('#bkIn'), v = a.value.trim(), s = $('#bkStart').value, g = $('#bkGoal').value; if (!v) return a.focus(); if (!s || !g) return c.say('시작한 날과 다 읽을 날을 골라 주세요'); if (g < s) return c.say('다 읽을 날이 시작한 날보다 빨라요'); a.value = ''; run(async () => { try { await P.addBook(c.uid(), v, s, g); $('#bkGoal').value = ''; } catch (e) { a.value = v; throw e; } }); };
    $('#bkGo').addEventListener('click', goB); onEnter($('#bkIn'), goB);
    $('#spDate').value = $('#bkStart').value = dayKey(now());
  }

  // ---------- 낙서장 (칠판) ----------
  const ERASER = 4;
  let chalk = -1, target = '', page = 0, live = null; // live: 지금 긋는 중인 선
  const letters = (t) => { const ch = [...t], size = Math.min(104, Math.floor(650 / Math.max(5, ch.length))); return ch.map((k, i) => { const w = k === ' ' ? size * 0.28 : /[!?.~]/.test(k) ? size * 0.42 : size, col = LETTER[i % 6], g = `<text x="50" y="88"`;
    return `<svg viewBox="0 0 100 112" preserveAspectRatio="xMidYMid slice" style="width:${w}px;height:${size * 1.12}px;transform:translateY(${[0, 7, -5, 5, -4, 3][i % 6]}px) rotate(${[-6, 4, -3, 6, -5, 5][i % 6]}deg)"><g font-family="Jua" font-size="96" text-anchor="middle" stroke-linejoin="round">${g} fill="${col}" stroke="${col}" stroke-width="23">${esc(k)}</text>${g} fill="#1c2823" stroke="#1c2823" stroke-width="15">${esc(k)}</text>${g} fill="${col}">${esc(k)}</text></g></svg>`; }).join(''); };
  const notes = () => [...x.notes].sort((a, b) => b.ts - a.ts);
  const replies = (n, k) => Object.entries(n.rs || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => a.ts - b.ts).slice(-k).map((r) => el('span', { class: 'rs', 'data-n': n.id, 'data-r': r.id, 'data-u': r.uid }, faceImg(r.uid), r.text));
  function drawBoard() {
    if (live) return;
    const all = notes(), pages = Math.max(1, Math.ceil(all.length / 4)); page = Math.min(page, pages - 1);
    const [big, ...small] = all.slice(page * 4, page * 4 + 4);
    const pick = (n) => () => { target = target === n.id ? '' : n.id; chalk = -1; drawBoard(); if (target) $('#ckIn').focus(); };
    const B = $('#ckBig'); B.textContent = ''; B.onclick = big ? pick(big) : null; B.disabled = !big;
    if (big) { const h = el('span', { class: 'bl' }); h.innerHTML = letters(big.text); B.append(h, el('span', { class: 'bw' + (target === big.id ? ' on' : '') }, faceImg(big.uid), `${c.name(big.uid)} 씀`)); }
    else B.append(el('span', { class: 'bl' })), (B.firstChild.innerHTML = letters('낙서장')), B.append(el('span', { class: 'bw', text: '아무거나 쓰고 그려 보세요' }));
    const R = $('#ckRs'); R.textContent = ''; if (big) R.append(...replies(big, 3));
    const S = $('#ckSmall'); S.textContent = '';
    small.forEach((n, i) => { const b = el('button', { class: 'cs' + (target === n.id ? ' on' : '') }, el('b', { text: n.text, style: `color:${['#8dbbe8', '#f3a6c8', '#f0d878'][i]}` }), el('span', { class: 'rs' }, faceImg(n.uid), `${c.name(n.uid)} 씀`), ...replies(n, 1)); b.style.transform = `rotate(${[-3, 2, -2][i]}deg)`; b.addEventListener('click', pick(n)); S.append(b); });
    drawStrokes();
    const t = all.find((n) => n.id === target); if (!t) target = '';
    document.querySelectorAll('#ckPens button').forEach((b, i) => b.classList.toggle('on', chalk === i));
    $('#ckDraw').style.pointerEvents = chalk < 0 ? 'none' : 'auto';
    $('#ckIn').placeholder = t ? `‘${t.text}’에 한마디 (${P.NOTE_LEN}자)` : `아무 말이나 쓰기 (${P.NOTE_LEN}자)`; $('#ckGo').textContent = t ? '한마디' : '쓰기';
    $('#ckDel').style.display = t && t.uid === c.uid() ? '' : 'none';
    $('#ckWipe').disabled = !x.strokes.some((s) => s.uid === c.uid());
    $('#ckDraw').classList.toggle('rub', chalk === ERASER);
    $('#ckOld').style.display = page < pages - 1 ? '' : 'none'; $('#ckNew').style.display = page > 0 ? '' : 'none';
  }
  function drawStrokes() { $('#ckLines').innerHTML = [...x.strokes].sort((a, b) => a.ts - b.ts).filter((s) => /^[ML\d ]+$/.test(s.d)).map((s) => `<path d="${s.d}" stroke="${CHALK[s.c] || WHITE}"/>`).join(''); }
  function buildBoard() {
    ['흰 분필', '분홍 분필', '노란 분필', '파란 분필'].forEach((n, i) => { const b = el('button', { title: `${n}: 누르고 칠판에 그려요` }, el('span', { style: `background:${CHALK[i]}` })); b.addEventListener('click', () => { chalk = chalk === i ? -1 : i; target = ''; drawBoard(); }); $('#ckPens').append(b); });
    // 지우개: 내가 그은 줄에 대고 문지르면 그 줄이 지워진다 (친구 낙서는 그대로)
    const eb = el('button', { id: 'ckErase', title: '지우개: 내가 그은 줄을 문질러서 지워요' }, el('span', { class: 'er' }), '지우개'); eb.addEventListener('click', () => { chalk = chalk === ERASER ? -1 : ERASER; target = ''; drawBoard(); if (chalk === ERASER) c.say(x.strokes.some((s) => s.uid === c.uid()) ? '내 낙서를 꾹 누른 채 문지르면 지워져요. 내가 쓴 글은 두 번 문질러요' : '내가 쓴 글은 두 번 문지르면 지워져요', 5000); }); $('#ckPens').append(eb);
    const pts = (d) => d.split(/[ML]/).filter(Boolean).map((p) => p.trim().split(' ').map(Number));
    const near = (s, [x0, y0]) => { const q = pts(s.d); return q.some(([ax, ay], i) => { const [bx, by] = q[Math.max(0, i - 1)], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((x0 - ax) * dx + (y0 - ay) * dy) / l)) : 0; return Math.hypot(ax + k * dx - x0, ay + k * dy - y0) < 13; }); };
    let rub = false, rubbed = {};
    const erase = (e) => { const p = at(e).split(' ').map(Number), hit = x.strokes.filter((s) => s.uid === c.uid() && s.id !== 'tmp' && near(s, p)); if (!hit.length) return false; x.strokes = x.strokes.filter((s) => !hit.includes(s)); drawBoard(); run(() => P.delStrokes(hit)); return true; };
    // 지우개를 댔는데 못 지우는 것이면 까닭을 말해 준다 (아무 반응이 없으면 고장처럼 보인다)
    const inside = (n, e) => { const r = n.getBoundingClientRect(); return e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4; };
    const why = (e) => {
      const p = at(e).split(' ').map(Number), other = x.strokes.find((s) => s.uid !== c.uid() && near(s, p));
      if (other) return c.say(`${c.name(other.uid)} 낙서예요. 그린 사람만 지울 수 있어요`, 4500);
      const list = notes().slice(page * 4, page * 4 + 4), els = [$('#ckBig'), ...document.querySelectorAll('#ckSmall .cs')], n = list[els.findIndex((b) => inside(b, e))];
      // 쓴 글·한마디: 실수로 날리지 않게 두 번 문질러야 지워진다
      const r = [...document.querySelectorAll('.bd .rs[data-r]')].find((b) => inside(b, e));
      const mineTwice = (path, what) => {
        if (rubbed.path === path && now() - rubbed.at < 5000) { rubbed = {}; run(async () => { await P.del(path); return '지웠어요'; }); return; }
        rubbed = { path, at: now() }; c.say(`${what} 한 번 더 문지르면 지워져요`, 5000);
      };
      if (r) return r.dataset.u === c.uid() ? mineTwice(`board/notes/${r.dataset.n}/rs/${r.dataset.r}`, '이 한마디를') : c.say(`${c.name(r.dataset.u)} 한마디예요. 쓴 사람만 지울 수 있어요`, 4500);
      if (n && n.uid === c.uid()) return mineTwice(`board/notes/${n.id}`, `‘${n.text}’을(를)`);
      if (n) return c.say(`${c.name(n.uid)} 글이에요. 쓴 사람만 지울 수 있어요`, 4500);
      if ([...document.querySelectorAll('.bd .deco path,.bd .deco circle,.bd .deco rect')].some((d) => inside(d, e))) return c.say('이건 칠판에 처음부터 있는 그림이라 안 지워져요', 4500);
      c.say('여기에는 지울 것이 없어요', 2500);
    };
    const sv = $('#ckDraw'), cur = $('#ckLive');
    const at = (e) => { const q = sv.getBoundingClientRect(), k = (v, n) => Math.max(0, Math.min(n, Math.round(v * n))); return `${k((e.clientX - q.left) / q.width, 880)} ${k((e.clientY - q.top) / q.height, 440)}`; };
    const end = () => { rub = false; if (!live) return; const s = live; live = null; cur.setAttribute('d', ''); const tmp = { id: 'tmp', uid: c.uid(), c: s.c, d: s.d, ts: now() }; x.strokes = [...x.strokes, tmp]; drawBoard(); run(async () => { try { await P.addStroke(c.uid(), s.c, s.d); } catch (e) { x.strokes = x.strokes.filter((z) => z !== tmp); drawBoard(); throw e; } }); };
    sv.addEventListener('pointerdown', (e) => { if (chalk < 0 || e.button) return; if (chalk === ERASER) { rub = true; try { sv.setPointerCapture(e.pointerId); } catch {} if (!erase(e)) why(e); return; } const p = at(e); live = { c: chalk, d: `M${p}L${p}`, p }; cur.setAttribute('stroke', CHALK[chalk]); cur.setAttribute('d', live.d); try { sv.setPointerCapture(e.pointerId); } catch {} });
    sv.addEventListener('pointermove', (e) => { if (rub) { erase(e); return; } if (!live) return; const p = at(e); if (p === live.p) return; live.p = p; live.d += `L${p}`; cur.setAttribute('d', live.d); if (live.d.length > P.STROKE_MAX - 12) { const k = live.c; end(); live = { c: k, d: `M${p}L${p}`, p }; } });
    sv.addEventListener('pointerup', end); sv.addEventListener('pointercancel', end);
    const go = () => { const i = $('#ckIn'), v = i.value.trim(); if (!v) return i.focus(); const t = target; i.value = ''; run(async () => { try { if (t) await P.addReply(c.uid(), t, v); else { page = 0; const s = c.store(); await P.addNote(c.me(), v, Object.keys(s.users).filter((id) => id !== c.uid() && s.plans[id])); if (!c.quiet()) c.play('complete'); } } catch (e) { i.value = v; throw e; } }); };
    $('#ckGo').addEventListener('click', go); onEnter($('#ckIn'), go);
    const sure = (b, fn) => { const label = b.textContent; b.addEventListener('click', () => { if (b.textContent === label) { b.textContent = '정말 지울까?'; setTimeout(() => { b.textContent = label; }, 3000); } else { b.textContent = label; run(fn); } }); };
    sure($('#ckDel'), async () => { const id = target; target = ''; await P.del(`board/notes/${id}`); });
    sure($('#ckWipe'), () => P.wipeMine(c.uid(), x.strokes));
    $('#ckOld').addEventListener('click', () => { page++; target = ''; drawBoard(); }); $('#ckNew').addEventListener('click', () => { page--; target = ''; drawBoard(); });
  }

  const draws = { cal: drawCal, log: drawLog, board: drawBoard };
  let q = 0; const draw = () => { cancelAnimationFrame(q); q = requestAnimationFrame(() => { if (x && draws[tab] && c.store() && c.store().ready) draws[tab](); }); };
  function show(t) { tab = t; for (const n of document.querySelectorAll('.pane')) n.classList.toggle('on', n.id === `p-${t}`); for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.t === t); draw(); }
  for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => show(b.dataset.t));
  buildCal(); buildLog(); buildBoard();
  return { start() { x = P.watchPages(draw); let once = 0; const t = setInterval(() => { if (x.strokes.length || ++once > 5) { clearInterval(t); const r = P.wipeMine(c.uid(), x.strokes, now() - 30 * 86400000); if (r) r.catch(() => {}); } }, 3000); }, draw, show, get tab() { return tab; } };
}
