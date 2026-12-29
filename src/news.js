// 업데이트 뒤 '바뀐 점' + '내 시간 정하기'. 다음 버전에는 news.json 맨 앞에 새 버전을 적으면 된다.
import { ref, get } from 'firebase/database';
import { db, ensureUser, el } from './fb.js';
import { DEFAULT_PLANS, cleanPlan } from './together.js';
import { savePlan } from './together-db.js';
import news from './news.json';

const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const num = (v) => String(v || '0').split('.').map(Number).reduce((a, n) => a * 1000 + (n || 0), 0);
let uid = null, old = null, denied = false, ready = null, char = 'black_cat';

function showNews() {
  const from = num(q.get('from'));
  const list = news.filter((n) => num(n.version) > from); const shown = list.length ? list : news.slice(0, 1);
  const box = $('#box'); box.textContent = '';
  const rows = el('div', { class: 'list' });
  const items = shown.flatMap((n) => n.items), PER = 4, pages = Math.ceil(items.length / PER); let page = 0;
  const fill = () => { rows.textContent = ''; for (const it of items.slice(page * PER, page * PER + PER)) rows.append(el('div', { class: 'r' }, el('img', { src: it.icon, alt: '' }), el('div', {}, el('b', { text: it.head }), el('span', { text: it.text })))); $('.foot .pg').textContent = pages > 1 ? `${page + 1} / ${pages}` : ''; go.textContent = page < pages - 1 || !(old || denied) ? '다음' : '알겠어요'; };
  const go = el('button', { class: 'go', text: '다음' }); go.disabled = true;
  box.append(el('h1', { text: shown[0].title }), rows, el('div', { class: 'foot' }, el('span', { class: 'pg' }), go));
  fill(); ready.then(() => { go.disabled = false; fill(); });
  go.addEventListener('click', () => { if (page < pages - 1) { page++; fill(); return; } window.api.newsSeen(); if (old || denied) window.api.newsClose(); else showPlan(); });
}
function showPlan() {
  $('#title').textContent = '내 시간 정하기';
  let p = old ? { ...old } : null, step = old ? 1 : 0;
  const box = $('#box');
  const draw = () => {
    box.textContent = '';
    const mid = el('div', { class: 'mid' }); box.append(mid);
    if (!step) { // 1) 어디서 쓰는지
      mid.append(el('h1', { text: '꼬물이 마을을 어디서 써?' }));
      const two = el('div', { class: 'two' });
      for (const [k, a, pose, ...lines] of [['home', '집에서, 밤까지', 'rest_01', '밤까지 알림이 와.', '밤 9시엔 오늘 결과도!'], ['office', '회사에서만', 'work_01', '알림은 소리 없이 작게.', '퇴근하면 조용해져.']]) {
        const c = el('button', { class: 'pk' + (p && p.place === k ? ' on' : '') }, el('img', { src: `assets/characters/${char}/${char}_${pose}.png`, alt: '' }), el('b', { text: a }), ...lines.map((x) => el('span', { text: x })));
        c.addEventListener('click', () => { if (!p || p.place !== k) p = { ...DEFAULT_PLANS[k] }; step = 1; draw(); }); two.append(c);
      }
      mid.append(two);
      if (denied) box.append(el('div', { class: 'foot c' }, el('span', { class: 'm', text: 'Firebase 규칙을 바꾼 뒤에 정할 수 있어요' })));
      return;
    }
    // 2) 몇 시부터 몇 시까지, 쉬는 요일
    const pickT = (key, from, to) => { const s = el('select', {}); for (let m = from; m <= to; m += 30) s.append(el('option', { value: String(m), text: m === 1440 ? '밤 12시' : `${m < 720 ? '오전' : '오후'} ${Math.floor(m / 60) % 12 || 12}시${m % 60 ? ' 30분' : ''}` })); s.value = String(p[key]); s.addEventListener('change', () => { p[key] = Number(s.value); }); return s; };
    const dw = el('div', { class: 'dw' });
    '일월화수목금토'.split('').forEach((d, i) => { const b = el('button', { class: p.off.includes(String(i)) ? 'on' : '', text: d }); b.addEventListener('click', () => { p.off = p.off.includes(String(i)) ? p.off.replace(String(i), '') : p.off + i; draw(); }); dw.append(b); });
    mid.append(el('h1', { text: '보통 몇 시부터 몇 시까지 써?' }), el('div', { class: 'tm' }, pickT('start', 300, 1200), '부터', pickT('end', 720, 1440), '까지'),
      el('h1', { class: 'h2', text: '쉬는 요일이 있으면 눌러 줘' }), dw);
    const m = el('span', { class: 'm', text: '' }), go = el('button', { class: 'go', text: '정했어' });
    go.disabled = denied;
    go.addEventListener('click', async () => {
      if (p.off.length >= 7) { m.textContent = '하루는 나와야 해요!'; return; }
      if (p.end <= p.start) { m.textContent = '끝나는 시간이 시작보다 늦어야 해요'; return; }
      go.disabled = true; m.textContent = '저장하는 중…';
      try { await savePlan(uid, p, old); if (!old) window.api.openTogether(); window.api.newsClose(); }
      catch (e) { console.error(e); go.disabled = false; m.textContent = '저장하지 못했어요. 인터넷 연결을 확인해 주세요.'; }
    });
    const back = el('button', { class: 'go back', text: '뒤로' }); back.addEventListener('click', () => { step = 0; draw(); });
    box.append(el('div', { class: 'foot c' }, back, go), el('div', { class: 'm2' }, m));
  };
  draw();
}
ready = (async () => {
  try { char = (await window.api.getConfig()).char || char; } catch {}
  try { uid = (await ensureUser()).uid; old = cleanPlan((await get(ref(db, `together/plans/${uid}`))).val()); } catch (e) { console.error(e); denied = true; }
})();
$('#x').addEventListener('click', () => { if (q.get('step') !== 'plan') window.api.newsSeen(); window.api.newsClose(); });
if (q.get('step') === 'plan') ready.then(showPlan); else showNews();
