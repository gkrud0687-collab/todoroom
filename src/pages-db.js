// 달력 · 운동 · 독서 · 칠판 데이터 (함께 보기 창의 나머지 세 탭)
import { ref, onValue, push, update, remove, serverTimestamp } from 'firebase/database';
import { db } from './fb.js';
import { sendMail } from './events.js';

export const CAL_MAX = 30, NOTE_LEN = 14, STROKE_MAX = 3000;
const list = (o) => Object.entries(o || {}).filter(([, v]) => v && v.uid).map(([id, v]) => ({ id, ...v }));

// x = { cal, sport, books, notes, strokes, days }
export function watchPages(onChange) {
  const x = { cal: [], sport: [], books: [], notes: [], strokes: [], days: {} };
  const on = (path, key, f = list) => onValue(ref(db, `together/${path}`), (s) => { x[key] = f(s.val()); onChange(key); }, () => {});
  on('cal', 'cal'); on('sport', 'sport'); on('books', 'books'); on('board/notes', 'notes'); on('board/strokes', 'strokes'); on('days', 'days', (v) => v || {});
  return x;
}
const add = (path, v) => push(ref(db, `together/${path}`), { ...v, ts: serverTimestamp() });
export const addCal = (uid, date, text, due) => add('cal', { uid, date, text: text.slice(0, CAL_MAX), ...(due ? { due: true } : {}) });
export const addSport = (uid, date, text, amount) => add('sport', { uid, date, text: text.slice(0, 20), amount: amount.slice(0, 12) });
export const addBook = (uid, title, start, goal) => add('books', { uid, title: title.slice(0, 40), start, goal });
export const setBook = (id, patch) => update(ref(db, `together/books/${id}`), patch);
export const del = (path) => remove(ref(db, `together/${path}`));

export async function addNote(me, text, to) {
  await add('board/notes', { uid: me.uid, text: text.slice(0, NOTE_LEN) });
  if (to.length) await sendMail(me, to, { type: 'party', text: text.slice(0, NOTE_LEN) }).catch(() => {});
}
export const addReply = (uid, id, text) => add(`board/notes/${id}/rs`, { uid, text: text.slice(0, NOTE_LEN) });
export const addStroke = (uid, c, d) => add('board/strokes', { uid, c, d });
export const delStrokes = (list) => update(ref(db, 'together/board/strokes'), Object.fromEntries(list.map((s) => [s.id, null])));
export const wipeMine = (uid, strokes, before = Infinity) => { const p = {}; for (const s of strokes) if (s.uid === uid && s.ts < before) p[s.id] = null; return Object.keys(p).length ? update(ref(db, 'together/board/strokes'), p) : null; };
