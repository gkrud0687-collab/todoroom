// 계절 꾸미기 스위치. 12월이 끝나면 SEASON 을 null 로 바꾸면 창 꾸미기가 모두 꺼져요.
// (캐릭터 소품은 src/acc.json 의 active 로 따로 켜고 꺼요)
export const SEASON = 'xmas';

// 할 일 창: 빨간 테두리 + 크림색 종이 + 트리 장식 + 내리는 눈
export function applyTodoSeason(doc = document) {
  if (SEASON !== 'xmas') return;
  doc.body.classList.add('xmas');
  const title = doc.querySelector('.title');
  if (title && !title.textContent.startsWith('🎄')) title.textContent = `🎄 ${title.textContent}`;
  // falling snow, on the paper behind the to-do rows (never over buttons, never catches clicks)
  const memo = doc.querySelector('#memo');
  const fall = doc.createElement('div'); fall.className = 'snowfall';
  const N = 18;
  for (let i = 0; i < N; i++) {
    const f = doc.createElement('i');
    f.textContent = '❄';
    const size = 7 + Math.random() * 7;
    const dur = 9 + Math.random() * 9;
    f.style.left = `${(i + Math.random()) * (360 / N)}px`;
    f.style.fontSize = `${size.toFixed(1)}px`;
    f.style.opacity = (0.45 + Math.random() * 0.4).toFixed(2);
    f.style.animationDuration = `${dur.toFixed(1)}s`;
    f.style.animationDelay = `${(-Math.random() * dur).toFixed(1)}s`;
    f.style.setProperty('--dx', `${Math.round(Math.random() * 24 - 12)}px`);
    fall.append(f);
  }
  if (memo) memo.after(fall); else doc.body.prepend(fall);
  // tree garland on top of the frame (5px higher so it clears the buttons)
  const deco = doc.createElement('img');
  deco.className = 'sdeco'; deco.src = 'assets/ui/xmas_todo_deco.png'; deco.alt = ''; deco.draggable = false;
  doc.body.append(deco);
}

// 가로 창(그림 맞추기·15일 보고서): 빨간 테두리 + 트리 장식 (눈은 그림을 방해하지 않게 넣지 않음)
export function applyWideSeason(doc = document) {
  if (SEASON !== 'xmas') return;
  doc.body.classList.add('xmas');
  const frame = doc.querySelector('.frame');
  if (frame) frame.style.filter = 'hue-rotate(95deg) saturate(1.25)';
  const title = doc.querySelector('.title');
  if (title) { title.style.color = '#b3261e'; title.style.top = '27px'; }
  const deco = doc.createElement('img');
  deco.src = 'assets/ui/xmas_wide_deco.png'; deco.alt = ''; deco.draggable = false;
  Object.assign(deco.style, { position: 'absolute', left: '0', top: `${WIDE_DECO_TOP}px`, width: '500px', height: '400px', pointerEvents: 'none', zIndex: '40' });
  doc.body.append(deco);
}
export const WIDE_DECO_TOP = -5;
