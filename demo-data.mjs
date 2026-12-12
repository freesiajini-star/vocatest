import {validatePhoto} from './core.mjs';
export function syntheticPhoto(index) {
  const source = index < 2 ? 'paper' : 'book';
  const page = source === 'paper' ? 2-index : index-1;
  const start = source === 'paper' ? 1+(page-1)*15 : 1+(page-1)*10;
  const count = source === 'paper' ? 15 : 10;
  const box = [0.1,0.1,0.3,0.1];
  const examples = [['decide','결정하다'],['decision','결정'],['careful','주의 깊은']];
  const words = Array.from({length:count}, (_,i) => {
    const [english,rawMeaning] = examples[i%examples.length];
    const issues = source === 'book' && page === 3 && i === 9 ? ['뜻 일부 가림 (합성)'] : [];
    return {number:start+i,page,row:source === 'paper' ? 1+Math.floor(i/2) : i+1,
      col:source === 'paper' ? i%2+1 : 1,english,rawMeaning:issues.length ? '' : rawMeaning,pos:[],box,issues};
  });
  const marks = [];
  if (page === 1 || (source === 'paper' ? page === 2 : page === 3)) {
    marks.push({edge:page === 1 ? 'start' : 'end',date:'12-11',color:'검정',box,
      near:page === 1 && source === 'paper' ? [1,2] : [page === 1 ? 1 : 30],
      issues:page === 1 && source === 'paper' ? ['겹친 표시 (합성)'] : []});
  }
  return {source,rotation:index>2 ? 90 : 0,words,marks};
}
export const mockPhotos = () => Array.from({length:5}, (_,i)=>validatePhoto(syntheticPhoto(i)));
