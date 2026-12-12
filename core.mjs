export const sources = ['book','paper'];
export const today = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(now);
export function isExamDate(value) {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===value && [1,3,5].includes(date.getUTCDay());
}
export function nextExamDate(from=today()) {
  const date=new Date(from+'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10)!==from) throw Error('날짜를 확인하세요.');
  while (![1,3,5].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}
export const normalize = s => s.normalize('NFC').trim()
  .replace(/^(?:(?:어|음|아)[\s,.…]+)+/u,'')
  .replace(/[\s.!?…·。！？]/gu,'');
export function grade(text, answers) {
  const allowed = new Set(answers.map(normalize).filter(Boolean));
  const parts = text.split(/[,，、;；]/u).map(normalize);
  if (allowed.has(normalize(text))) return true;
  return parts.every(part => {
    if (!part) return false;
    const reachable = new Set([0]);
    for (let i = 0; i < part.length; i++) {
      if (!reachable.has(i)) continue;
      for (const answer of allowed) {
        if (part.startsWith(answer, i)) reachable.add(i + answer.length);
      }
    }
    return reachable.has(part.length);
  });
}
const commands = {
  repeat: ['다시','뭐라고','다시 말해 줘','다시 읽어 줘','뭐야'],
  spell: ['스펠링','스펠링 뭐지','철자','철자 알려줘'],
  pause: ['잠깐','잠깐만','멈춰','일시 정지'],
  appeal: ['나 맞게 말했는데'],
  unknown: ['모르겠어'],
  resume: ['계속','시작']
};
export const command = text => Object.keys(commands).find(key =>
  commands[key].some(value => normalize(text) === normalize(value)));
const byNumber = (a,b) => a.number-b.number;
export function orderWords(words, order, random = Math.random) {
  const sorted = [...words].sort((a,b) => {
    if (a.source !== b.source) return sources.indexOf(a.source)-sources.indexOf(b.source);
    if (a.source === 'paper' && order === 'vertical') return a.page-b.page || a.col-b.col || a.row-b.row || byNumber(a,b);
    if (a.source === 'paper' && order === 'horizontal') return a.page-b.page || a.row-b.row || a.col-b.col || byNumber(a,b);
    return (a.source === 'book' ? a.page-b.page : 0) || byNumber(a,b);
  });
  if (order === 'reverse') sorted.reverse();
  if (order === 'random') {
    for (let i = sorted.length-1; i > 0; i--) {
      const j = Math.floor(random()*(i+1));
      [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
    }
  }
  return sorted;
}
const positive = n => Number.isSafeInteger(n) && n > 0;
const string = x => typeof x === 'string';
const nonempty = x => string(x) && Boolean(x.trim());
const strings = x => Array.isArray(x) && x.every(string);
const bbox = x => Array.isArray(x) && x.length === 4 &&
  x.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
  x[2] > 0 && x[3] > 0 && x[0]+x[2] <= 1 && x[1]+x[3] <= 1;
const monthDay = x => /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/u.test(x);
export function validatePhoto(data) {
  if (!data || !sources.includes(data.source) || ![0,90,180,270].includes(data.rotation) ||
    !Array.isArray(data.words) || !Array.isArray(data.marks)) throw Error('사진 분석 형식 오류');
  for (const w of data.words) {
    if (!w || ![w.page,w.row,w.col,w.number].every(positive) || !nonempty(w.english) ||
      !string(w.rawMeaning) || !strings(w.pos) || !bbox(w.box) || !strings(w.issues)) throw Error('단어 분석 형식 오류');
  }
  for (const m of data.marks) {
    if (!m || !['start','end','unknown'].includes(m.edge) || !monthDay(m.date) ||
      !nonempty(m.color) || !Array.isArray(m.near) || !m.near.length ||
      !m.near.every(positive) || !bbox(m.box) || !strings(m.issues)) throw Error('날짜 표시 형식 오류');
  }
  return data;
}
export function rangeCandidates(photos, source, date) {
  const marks = photos.filter(p => p.source === source).flatMap(p => p.marks)
    .filter(m => m.date === date.slice(5));
  const candidates = [];
  for (const start of marks.filter(m => m.edge === 'start')) {
    for (const end of marks.filter(m => m.edge === 'end' && m.color === start.color)) {
      for (const from of start.near) for (const to of end.near) {
        if (from <= to) candidates.push({from,to,color:start.color,issues:[...start.issues,...end.issues]});
      }
    }
  }
  return candidates;
}
export function selectRange(words, from, to) {
  if (!positive(from) || !positive(to) || from > to || to-from > 1000) throw Error('시작과 끝 번호를 확인하세요.');
  const selected = words.filter(w => w.number >= from && w.number <= to).sort(byNumber);
  for (let n = from; n <= to; n++) {
    const count = selected.filter(w => w.number === n).length;
    if (count !== 1) throw Error(count ? n+'번 중복' : n+'번 누락');
  }
  for (let i = 1; i < selected.length; i++) {
    if (selected[i].page < selected[i-1].page) throw Error('페이지 순서 충돌');
  }
  if (new Set(selected.map(w => [w.page,w.row,w.col].join(':'))).size !== selected.length) throw Error('행과 열 위치 충돌');
  return selected;
}
export function publishable(draft) {
  if (!draft.date || !/^\d{4}-\d\d-\d\d$/u.test(draft.date) ||
    Number.isNaN(Date.parse(draft.date)) || new Date(draft.date).toISOString().slice(0,10) !== draft.date)
    throw Error('시험 날짜를 확인하세요.');
  return sources.flatMap(source => {
    const {from,to,confirmed,words} = draft.groups[source];
    if (to-from !== 29) throw Error('자료별로 정확히 30개가 필요합니다.');
    if (!confirmed) throw Error('두 자료의 시작과 끝 번호를 확인하세요.');
    return selectRange(words,from,to).map(w => {
      if (!w.verified || !nonempty(w.english) || !nonempty(w.rawMeaning) ||
          ![w.page,w.row,w.col].every(positive) || !Array.isArray(w.answers) ||
          !w.answers.length || w.answers.some(a => !string(a) || !normalize(a))) {
        throw Error(w.number+'번 원문, 위치, 채점용 뜻을 검수하세요.');
      }
      const {number,page,row,col,english,rawMeaning,answers,pos} = w;
      return {id:source+':'+number,source,number,page,row,col,english,rawMeaning,answers,pos:pos || [],verified:true};
    });
  });
}
export function planDates(anchor, count = 8) {
  const date = new Date(anchor.date+'T00:00:00Z');
  if (!isExamDate(anchor.date) || !sources.every(s=>positive(anchor[s]))) {
    throw Error('월·수·금 기준일과 자료별 첫 번호를 확인하세요.');
  }
  return Array.from({length:count}, (_,i) => {
    if (i) date.setUTCDate(date.getUTCDate() + (date.getUTCDay() === 5 ? 3 : 2));
    const groups = Object.fromEntries(sources.map(s=>[s,{from:anchor[s]+i*30,to:anchor[s]+i*30+29}]));
    return {date:date.toISOString().slice(0,10),groups};
  });
}

