// 업데이트 뒤 '바뀐 점' + '내 시간 정하기'. 다음 버전에는 news.json 맨 앞에 새 버전을 적으면 된다.
import { ref, get } from 'firebase/database';
import { db, ensureUser, el } from './fb.js';
import { DEFAULT_PLANS, cleanPlan } from './together.js';
import { savePlan } from './together-db.js';
import news from './news.json';

const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const num = (v) => String(v || '0').split('.').map(Number).reduce((a, n) => a * 1000 + (n || 0), 0);
let uid = null, old = null, denied = false, ready = null;

function showNews() {
  const from = num(q.get('from'));
  const list = news.filter((n) => num(n.version) > from); const shown = list.length ? list : news.slice(0, 1);
  const box = $('#box'); box.textContent = '';
  const rows = el('div', { class: 'list' });
  for (const n of shown) for (const it of n.items) rows.append(el('div', { class: 'r' }, el('img', { src: it.icon, alt: '' }), el('div', {}, el('b', { text: it.head }), el('span', { text: it.text }))));
  const go = el('button', { class: 'go', text: '다음' }); go.disabled = true;
  box.append(el('h1', { text: shown[0].title }), rows, el('div', { class: 'foot' }, el('span', { class: 'm' }), go));
  ready.then(() => { go.disabled = false; if (old || denied) go.textContent = '알겠어요'; });
  go.addEventListener('click', () => { window.api.newsSeen(); if (old || denied) window.api.newsClose(); else showPlan(); });
}
function showPlan() {
  $('#title').textContent = '내 시간 정하기';
  let p = old ? { ...old } : null;
  const box = $('#box');
  const draw = () => {
    box.textContent = '';
    box.append(el('h1', { text: '꼬물이 마을을 어디서 써?' }));
    const two = el('div', { class: 'two' });
    for (const [k, a, b] of [['home', '집에서, 밤까지', '밤 9시에 오늘 결과도 떠'], ['office', '회사에서만', '퇴근하면 조용. 소리 없이 작게만 떠']]) {
      const c = el('button', { class: 'pk' + (p && p.place === k ? ' on' : '') }, el('b', { text: a }), el('span', { text: b }));
      c.addEventListener('click', () => { p = { ...DEFAULT_PLANS[k] }; draw(); }); two.append(c);
    }
    box.append(two);
    if (p) {
      const pickT = (key, from, to) => { const s = el('select', {}); for (let m = from; m <= to; m += 30) s.append(el('option', { value: String(m), text: m === 1440 ? '밤 12시' : `${m < 720 ? '오전' : '오후'} ${Math.floor(m / 60) % 12 || 12}시${m % 60 ? ' 30분' : ''}` })); s.value = String(p[key]); s.addEventListener('change', () => { p[key] = Number(s.value); }); return s; };
      box.append(el('div', { class: 'q', text: '보통 몇 시부터 몇 시까지 써?' }), el('div', { class: 'tm' }, pickT('start', 300, 1200), '부터', pickT('end', 720, 1440), '까지'));
      const dw = el('div', { class: 'dw' });
      '일월화수목금토'.split('').forEach((d, i) => { const b = el('button', { class: p.off.includes(String(i)) ? 'on' : '', text: d }); b.addEventListener('click', () => { p.off = p.off.includes(String(i)) ? p.off.replace(String(i), '') : p.off + i; draw(); }); dw.append(b); });
      box.append(el('div', { class: 'q', text: '쉬는 요일이 있으면 눌러 줘' }), dw);
    }
    const m = el('span', { class: 'm', text: denied ? 'Firebase 규칙을 바꾼 뒤에 정할 수 있어요' : '' }), go = el('button', { class: 'go', text: '정했어' });
    go.disabled = !p || denied;
    go.addEventListener('click', async () => {
      if (p.off.length >= 7) { m.textContent = '하루는 나와야 해요!'; return; }
      if (p.end <= p.start) { m.textContent = '끝나는 시간이 시작보다 늦어야 해요'; return; }
      go.disabled = true; m.textContent = '저장하는 중…';
      try { await savePlan(uid, p, old); window.api.newsClose(); if (!old) window.api.openTogether(); }
      catch (e) { console.error(e); go.disabled = false; m.textContent = '저장하지 못했어요. 인터넷 연결을 확인해 주세요.'; }
    });
    box.append(el('div', { style: 'flex:1' }), el('div', { class: 'foot' }, m, go));
  };
  draw();
}
ready = (async () => {
  try { uid = (await ensureUser()).uid; old = cleanPlan((await get(ref(db, `together/plans/${uid}`))).val()); } catch (e) { console.error(e); denied = true; }
})();
$('#x').addEventListener('click', () => { if (q.get('step') !== 'plan') window.api.newsSeen(); window.api.newsClose(); });
if (q.get('step') === 'plan') ready.then(showPlan); else showNews();
