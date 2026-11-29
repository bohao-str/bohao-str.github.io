const minute = 60_000;
const day = 24 * 60 * minute;
const limit = 365;
export const grades = {again: '忘了', hard: '吃力', good: '记得', easy: '轻松'};

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
});
export function studyDate(now = Date.now()) {
  return calendar.format(new Date(now));
}
export function shuffled(ids, book, date) {
  // Fisher–Yates with a seed shared by every device on the same study day.
  let seed = 2166136261;
  for (const c of book + '/' + date) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  const result = ids.slice();
  for (let i = result.length - 1; i > 0; --i) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 4294967296 * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function nextReview(previous, grade, now = Date.now()) {
  if (!Object.hasOwn(grades, grade)) throw Error('无法识别这个评分。');
  if (grade === 'again') return {seen:true, weak:true, interval:0, last:now, due:now + 10 * minute};
  const start = {hard:1, good:3, easy:7};
  const factor = {hard:1.2, good:2.1, easy:2.8};
  const old = Math.max(0, previous.interval || 0);
  let days = start[grade];
  if (old > 0) {
    const elapsed = Math.max(0, now - previous.last) / day;
    // An extra practice before the due date contributes only the elapsed fraction.
    const fraction = Math.min(1, elapsed / old);
    const gain = Math.max(1, old * (factor[grade] - 1));
    days = Math.max(1, Math.round(old + gain * fraction));
    if (grade === 'hard' && previous.due > now) days = Math.max(1, Math.ceil(old * 0.65));
  }
  days = Math.min(limit, days);
  let due = now + days * day;
  if (old > 0 && previous.due > now && grade !== 'hard') due = Math.max(now + 10 * minute, Math.min(due, previous.due + Math.round((days - old) * day)));
  return {seen:true, weak:grade === 'hard', interval:days, last:now, due};
}
export function waitLabel(ms) {
  if (ms <= 0) return '现在';
  if (ms < 60 * minute) return Math.ceil(ms / minute) + ' 分钟';
  if (ms < day) return Math.ceil(ms / (60 * minute)) + ' 小时';
  return Math.round(ms / day) + ' 天';
}
