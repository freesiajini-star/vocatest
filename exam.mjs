import {grade} from './core.mjs';
let nextToken = 0;
export class Exam {
  constructor(snapshot) {
    this.data = structuredClone(snapshot);
    this.state = 'idle';
    this.token = 0;
    this.retries = 0;
  }
  get word() { return this.data.words[this.data.index]; }
  enter(state) {
    this.state = state;
    this.token = ++nextToken; return this.token;
  }
  current(token) { return token === this.token; }
  commit(token, answer, unknown = false) {
    if (!this.current(token) || !['listening','error'].includes(this.state) || !this.word) return;
    const outcome = !unknown && grade(answer,this.word.answers);
    const entry = {wordId:this.word.id,outcome};
    this.data.attempts[this.data.index] = entry;
    this.data.index++;
    this.retries = 0;
    this.enter(outcome ? 'speaking' : 'feedback');
    return entry;
  }
  appeal() {
    if (!['listening','error','completed','paused'].includes(this.state) || !this.data.index) return false;
    this.data.index--;
    this.data.attempts.length = this.data.index;
    this.retries = 0;
    this.enter('speaking');
    return true;
  }
  fail() {
    this.retries++;
    return this.enter(this.retries <= 2 ? 'retry' : 'error');
  }
}
export function weakWords(first, reviews) {
  const attempts = [...first.attempts,...reviews.flatMap(r => r.attempts)];
  const ranked = first.words.map(word => {
    const rows = attempts.filter(a => a.wordId === word.id);
    return {word,rate:rows.length ? rows.filter(a => a.outcome).length/rows.length : 1};
  });
  return ranked.filter(row => row.rate < 1).sort((a,b) => a.rate-b.rate).map(row => row.word);
}

