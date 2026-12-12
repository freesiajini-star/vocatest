const upper = {x:0,y:0,w:1,h:.52};
const lower = {x:0,y:.48,w:1,h:.52};
export function regionsFor(layout) {
  const halves = layout==='single' ? [{x:0,w:1}] : [{x:0,w:.52},{x:.48,w:.52}];
  return halves.flatMap((half,id)=>[upper,lower].map(band=>({...band,...half,id})));
}
const numberToken = /^\d{1,5}[.)·:]?$/u;
const numberFrom = text => Number(text.replace(/[.)·:]$/u,''));
const englishToken = /^[A-Za-z]+(?:[-’'][A-Za-z]+)*$/u;
const hangul = /[가-힣]/u;
const centerY = word => word.box[1]+word.box[3]/2;
function nearby(number, token, from, to) {
  const gap=token.box[0]-number.box[0]-number.box[2];
  const delta=Math.abs(centerY(token)-centerY(number));
  return gap>=from && gap<=to && delta<=Math.max(.007,number.box[3]*.72);
}
function spatialLines(lines,layout,found) {
  const regions=Map.groupBy(lines,line=>line.region);
  const results=[];
  for (const [region,entries] of regions) {
    const tokens=entries.flatMap(entry=>entry.words);
    const edge=region===0 ? 0 : .48;
    const numbers=tokens.filter(w=>numberToken.test(w.text) && !found.has(numberFrom(w.text)) &&
      w.box[0]>=edge && w.box[0]<edge+(layout==='single'?.31:.24));
    for (const number of numbers) {
      const english=tokens.filter(token=>englishToken.test(token.text) && nearby(number,token,-.003,.19))
        .sort((a,b)=>a.box[0]-b.box[0] || Math.abs(centerY(number)-centerY(a))-Math.abs(centerY(number)-centerY(b)))[0];
      if (!english) continue;
      const meaning=tokens.filter(token=>hangul.test(token.text) && nearby(english,token,.014,.35))
        .sort((a,b)=>a.box[0]-b.box[0]);
      const sameColumn=meaning.filter(token=>layout==='single' || token.box[0]<edge+.53);
      results.push({region,words:[number,english,...sameColumn],spatial:true});
    }
  }
  return results;
}
const cleanBox = ([x,y,w,h])=>[x,y,Math.min(w,1-x),Math.min(h,1-y)];
export function rowsFromOcr(lines,{layout,rotation,page}) {
  const source=layout==='paper'?'paper':'book';
  const candidates=new Map();
  function collect(line) {
    const words=line.words.toSorted((a,b)=>a.box[0]-b.box[0]);
    const start=words.findIndex(word=>!/^[-|□☐•·]+$/u.test(word.text));
    const numberWord=words[start];
    if (!numberWord || !numberToken.test(numberWord.text) || !englishToken.test(words[start+1]?.text||'')) return;
    const number=numberFrom(numberWord.text);
    if (!number) return;
    const rest=words.slice(start+1);
    const meaningStart=rest.findIndex(word=>hangul.test(word.text));
    // Only take a contiguous run of Latin tokens after the printed number.
    const latin=[];
    for (const token of rest) {
      if (!englishToken.test(token.text)) break;
      latin.push(token.text);
    }
    const meaning=meaningStart<0?'':rest.slice(meaningStart).map(word=>word.text).join(' ');
    const box=cleanBox(numberWord.box);
    if (box[2]<=0 || box[3]<=0) return;
    const entry={number,english:latin.join(' '),rawMeaning:meaning,box,region:line.region,pos:[],
      issues:['OCR 초안 · 원문과 위치 확인 필요',...(meaning?[]:['뜻을 읽지 못함']),...(line.spatial?['번호와 영단어의 위치 대응 확인 필요']:[])]};
    const old=candidates.get(number);
    if (!old) candidates.set(number,entry);
    else if (old.english!==entry.english || (old.rawMeaning && meaning && old.rawMeaning!==meaning)) {
      if (!old.issues.includes('분할 인식 결과가 서로 다름')) old.issues.push('분할 인식 결과가 서로 다름');
    } else if (!old.rawMeaning && meaning) old.rawMeaning=meaning;
  }
  for (const line of lines) collect(line);
  for (const line of spatialLines(lines,layout,candidates)) collect(line);
  const order=[...candidates.values()].sort((a,b)=>a.region-b.region || a.box[1]-b.box[1]);
  const counts=[0,0];
  const words=order.map(({region,...word})=>({
    ...word,page:page+(layout==='spread'?region:0),col:source==='paper'?region+1:1,row:++counts[region]
  }));
  return {source,rotation,words,marks:[]};
}

