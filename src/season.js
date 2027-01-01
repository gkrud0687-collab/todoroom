// 계절 꾸미기 스위치. 컴퓨터 날짜가 12월이면 저절로 켜지고, 1월 1일이 되면 저절로 꺼진다.
// (캐릭터 소품도 같이. 12월에도 소품만 빼려면 src/acc.json 의 active 를 false 로)
// 켜 둔 채 달이 바뀌면 할 일 창과 캐릭터 창이 스스로 새로고침해서 바뀐다.
export const SEASON = new Date().getMonth() === 11 ? 'xmas' : null;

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

// 가로 창(그림 맞추기·15일 보고서): 빨간 테두리 + 트리 장식 + 종이 위에만 내리는 눈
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
  // falling snow on the paper only; the drawing sheet and boxes sit on top of it
  const bg = doc.querySelector('.bg');
  if (bg) bg.after(makeSnow(doc, { left: 22, top: 58, width: 456, height: 318, n: 26 }));
}
export const WIDE_DECO_TOP = -5;

function makeSnow(doc, { left, top, width, height, n }) {
  if (!doc.getElementById('snowcss')) {
    const st = doc.createElement('style'); st.id = 'snowcss';
    st.textContent = `.snowfall2{position:absolute;overflow:hidden;border-radius:9px;pointer-events:none}
.snowfall2 i{position:absolute;top:-16px;font-style:normal;color:#a9c8ee;text-shadow:0 0 1px #fff,0 0 3px #fff;animation:snowfall2 linear infinite;will-change:transform}
@keyframes snowfall2{0%{transform:translate(0,0) rotate(0deg)}50%{transform:translate(var(--dx),var(--half)) rotate(180deg)}100%{transform:translate(calc(var(--dx) * -0.4),var(--full)) rotate(360deg)}}`;
    doc.head.append(st);
  }
  const box = doc.createElement('div'); box.className = 'snowfall2';
  Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  box.style.setProperty('--half', `${Math.round((height + 20) / 2)}px`);
  box.style.setProperty('--full', `${height + 20}px`);
  for (let i = 0; i < n; i++) {
    const f = doc.createElement('i'); f.textContent = '❄';
    const dur = 9 + Math.random() * 9;
    f.style.left = `${(i + Math.random()) * (width / n)}px`;
    f.style.fontSize = `${(7 + Math.random() * 7).toFixed(1)}px`;
    f.style.opacity = (0.45 + Math.random() * 0.4).toFixed(2);
    f.style.animationDuration = `${dur.toFixed(1)}s`;
    f.style.animationDelay = `${(-Math.random() * dur).toFixed(1)}s`;
    f.style.setProperty('--dx', `${Math.round(Math.random() * 24 - 12)}px`);
    box.append(f);
  }
  return box;
}

// 캐릭터 주변 눈: 12월에만, 설정에서 끌 수 있음 (config.petSnow === false 이면 끔)
export function petSnowOn(cfg) { return SEASON === 'xmas' && !(cfg && cfg.petSnow === false); }
// small falling-snow box (used around characters and under the little cloud)
export function snowBox(doc, { left, top, width, height, n, size = [3, 7], speed = [2.5, 5], mask = '' }) {
  const box = doc.createElement('div'); box.className = 'psnow';
  Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  if (mask) { box.style.maskImage = mask; box.style.webkitMaskImage = mask; }
  for (let i = 0; i < n; i++) {
    const f = doc.createElement('i'); // a soft round white dot
    const d = speed[0] + Math.random() * (speed[1] - speed[0]);
    const r = (size[0] + Math.random() * (size[1] - size[0])).toFixed(1);
    f.style.left = `${((i + Math.random()) * width / n).toFixed(1)}px`;
    f.style.width = `${r}px`; f.style.height = `${r}px`;
    f.style.opacity = (0.75 + Math.random() * 0.25).toFixed(2);
    f.style.animationDuration = `${d.toFixed(2)}s`;
    f.style.animationDelay = `${(-Math.random() * d).toFixed(2)}s`;
    f.style.setProperty('--dx', `${Math.round(Math.random() * 12 - 6)}px`);
    f.style.setProperty('--h', `${height + 14}px`);
    f.style.setProperty('--h2', `${(height + 14) / 2}px`);
    box.append(f);
  }
  return box;
}
