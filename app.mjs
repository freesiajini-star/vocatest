import {decryptExam} from './exam-transfer.mjs';
import {command,normalize,orderWords,isExamDate,nextExamDate} from './core.mjs?v=10';
import {store} from './store.mjs';
import {Exam,weakWords} from './exam.mjs';
import {mockPhotos} from './demo-data.mjs';
import {listen,pickVoice,speak,stopSpeech} from './speech.mjs?v=6';
const $ = id=>document.getElementById(id);
const recordings = new Map(['decide','decision','careful'].map(word=>[word,'./audio/'+word+'.ogg']));
const demoRecording = (text,lang)=>lang==='en-US' ? recordings.get(text.toLowerCase()) : undefined;
let run;
let exam;
let wake;
let timing;
const latency=[];
const labels={speaking:'단어를 듣고 뜻을 말하세요',listening:'듣고 있어요',paused:'일시 정지',
  retry:'다시 말해 주세요',feedback:'원문 뜻을 읽고 있어요',error:'직접 입력하거나 다시 듣기를 눌러 주세요.'};
function show(id) {
  for (const panel of ['home','test','done']) $(panel).hidden=panel!==id;
}
function save() {
  if (!exam || !run) return;
  run[run.active]=exam.data;
  try {store.write('session',run);} catch {$('notice').textContent='진행을 기기에 저장하지 못했습니다.';}
}
function updateVoice() {
  const lang=$('accent').value;
  const voice=pickVoice(lang);
  $('voice').textContent=voice ? (voice.lang.toLowerCase()===lang.toLowerCase()?'선택한 음성 · ':'대체 음성 · ')+voice.name :
    '이 브라우저에서 영어 음성을 찾지 못했습니다.';
  $('voice').textContent+=(lang==='en-US'?' 미국식 예제는 발음 녹음으로 재생합니다.':'');
}
let currentAssignment;
function renderAssignment(item) {
  currentAssignment=item;
  $('summary').textContent=item ? (item.synthetic?'합성 DEMO · ':'')+'단어장 30개 · 유인물 30개 · 버전 '+item.version : '이 날짜에 게시된 시험이 없습니다.';
  $('start').disabled=!item;
}
async function home() {
  show('home');
  const date=$('examDate').value;
  const imported=store.read('imported',{})[date];
  renderAssignment(imported || store.read('published',{})[date]);
  $('restore').disabled=!store.read('session',null);
  updateVoice();
  if (!imported) $('summary').textContent='공개 예제 · 합성 단어 60문항';
}
function render() {
  const {index,words}=exam.data;
  const state=exam.state;
  document.querySelector('.question').dataset.state=state;
  $('answerPhase').hidden=state!=='feedback';
  const accepts=['listening','error'].includes(state);
  $('step').textContent=index+' / '+words.length+' 응답';
  $('progress').max=words.length;
  $('progress').value=index;
  $('status').textContent=labels[state] || '';
  $('pause').textContent=state==='paused'?'계속하기':'일시 정지';
  for (const id of ['repeat','spell','unknown','appeal']) $(id).disabled=!accepts || id==='appeal'&&!index;
  for (const node of $('manual').querySelectorAll('input,button')) node.disabled=!accepts;
}
function enter(state) {
  const token=exam.enter(state);
  stopSpeech();
  render();
  return token;
}
async function acquireWake() {
  if (document.hidden || wake || !navigator.wakeLock) return;
  try {
    const lock=await navigator.wakeLock.request('screen');
    if ($('test').hidden || exam?.state==='paused') {await lock.release();return;}
    wake=lock;
    lock.addEventListener('release',()=>{if(wake===lock) wake=undefined;});
  } catch { /* Background and unsupported permissions are handled by pause. */ }
}
function releaseWake() {wake?.release().catch(()=>{});wake=undefined;}
function fallback(message) {
  enter('error');
  $('manual').hidden=false;
  $('toggleManual').setAttribute('aria-expanded','true');
  $('status').textContent=message+' 직접 입력하거나 다시 듣기를 눌러 주세요.';
}
function hearing() {
  const token=enter('listening');
  listen((text,confidence,end,final)=>{
    if (!exam.current(token)) return;
    if (!normalize(text) || confidence>0 && confidence<.55) {retry();return;}
    answer(text,{end,final});
  },reason=>{
    if (!exam.current(token)) return;
    if (['no-speech','nomatch','aborted'].includes(reason)) retry();
    else fallback('마이크를 사용할 수 없습니다 ('+reason+').');
  });
}
async function retry() {
  timing=undefined;
  if (++exam.retries>2) {fallback('음성을 확실히 듣지 못했습니다.');return;}
  const token=enter('retry');
  const ok=await speak('다시 말해 주세요.','ko-KR',()=>exam.current(token));
  if (!exam.current(token)) return;
  if (ok) hearing();
  else fallback('다시 말하기 안내를 재생하지 못했습니다.');
}
async function prompt(spell=false) {
  if (!exam.word) {complete();return;}
  const token=enter('speaking');
  const lang=run.accent;
  const valid=()=>exam.current(token);
  const text=exam.word.english;
  const parts=spell?[...(text.match(/[a-z]/gi)||[]).map(c=>c.toUpperCase()),text]:[text];
  for (const part of parts) {
    const recording=run.synthetic ? demoRecording(part,lang) : undefined;
    const ok=await speak(part,lang,valid,time=>{
      if (!timing) return;
      latency.push({recognition:timing.end === undefined ? null : timing.final-timing.end,
        tts:time-timing.final,total:timing.end === undefined ? null : time-timing.end});
      timing=undefined;
    },recording);
    if (!valid()) return;
    if (!ok) {
      timing=undefined;
      if (spell && run.synthetic && demoRecording(text,lang)) {
        $('heard').textContent='영어 음성이 없어 철자를 읽을 수 없습니다.';
        await prompt();
        return;
      }
      fallback(pickVoice(lang) || recording ? '영어 소리를 재생하지 못했습니다.' : '이 브라우저에 영어 음성이 없습니다. 영어 음성이 있는 브라우저에서 열거나 미국식 예제를 선택하세요.');
      return;
    }
  }
  hearing();
}
async function answer(text,clock) {
  if (!['listening','error'].includes(exam.state) || !normalize(text)) return;
  const action=command(text);
  if (action==='repeat' || action==='resume') {prompt();return;}
  if (action==='spell') {prompt(true);return;}
  if (action==='pause') {pause();return;}
  if (action==='appeal') {if(exam.data.index) appeal();else prompt();return;}
  const item=exam.word;
  const outcome=exam.commit(exam.token,text,action==='unknown');
  if (!outcome) return;
  const token=exam.token;
  stopSpeech();
  $('heard').textContent='응답 · '+text;
  save();
  render();
  if (outcome.outcome) {
    timing=clock;
    prompt();
  } else {
    $('status').textContent='원문 뜻 · '+item.rawMeaning;
    await speak(item.rawMeaning,'ko-KR',()=>exam.current(token));
    if (exam.current(token)) prompt();
  }
}
function pause() {
  timing=undefined;
  enter('paused');
  releaseWake();
  save();
}
function appeal() {
  if (!exam.appeal()) return;
  if (run.active==='review') run.reviews=run.reviews.filter(r=>r.id!==exam.data.id);
  timing=undefined;
  $('heard').textContent='';
  show('test');
  save();
  acquireWake();
  prompt();
}
function complete() {
  timing=undefined;
  enter('completed');
  releaseWake();
  save();
  show('done');
  if (run.active==='review') {
    run.reviews = [...run.reviews.filter(r=>r.id!==exam.data.id),structuredClone(exam.data)];
    save();
  }
  const score=data=>data.attempts.filter(a=>a.outcome).length+' / '+data.words.length;
  $('result').textContent=(run.synthetic?'합성 DEMO · ':'')+'최초 시험 '+score(run.first)+
    (run.active==='first'?'':' · 이번 복습 '+score(exam.data));
  const percentile=(key,p)=>{
    const values=latency.map(x=>x[key]).filter(x=>x!==null).sort((a,b)=>a-b);
    return values.length?Math.round(values[Math.ceil(values.length*p)-1])+' ms':'측정 없음';
  };
  $('timing').textContent=latency.length ? '음성 지연 p50 / p95 · '+[['recognition','인식 확정'],['tts','확정 후 다음 단어'],['total','전체']]
    .map(([k,n])=>n+' '+percentile(k,.5)+' / '+percentile(k,.95)).join(' · ') : '';
  const misses=exam.data.attempts.filter(a=>!a.outcome);
  $('missed').replaceChildren(...misses.map(a=>{
    const w=exam.data.words.find(entry=>entry.id===a.wordId);
    const li=document.createElement('li');
    li.textContent=w.english+' · '+w.rawMeaning;
    return li;
  }));
  $('review').disabled=!weakWords(run.first,run.reviews).length;
}
const snapshot=words=>({words,index:0,attempts:[]});
function begin(item) {
  const scope=$('scope').value;
  let words;
  if (scope==='weak' && !item.synthetic) {
    const old=store.read('session',null);
    if (old?.date===item.date && old.version===item.version && old.first.index===old.first.words.length) {
      run=old; review();return;
    }
    words=[];
  } else words=item.words.filter(w=>scope==='all'||scope==='weak'||w.source===scope);
  if (!words.length) {$('notice').textContent='이 범위에서 출제할 단어가 없습니다.';return;}
  $('notice').textContent='';
  run={date:item.date,version:item.version,synthetic:item.synthetic,accent:$('accent').value,
    first:snapshot(orderWords(words,$('order').value)),reviews:[],active:'first'};
  launch(run.first);
}
function launch(data) {
  stopSpeech();
  exam=new Exam(data);
  latency.length=0;
  timing=undefined;
  $('heard').textContent='';
  show('test');
  save();
  acquireWake();
  prompt();
}
function review() {
  const words=weakWords(run.first,run.reviews);
  if (!words.length) {$('notice').textContent='복습할 단어가 없습니다.';return;}
  run.active='review';
  run.review={...snapshot(orderWords(words,'random')),id:crypto.randomUUID()};
  launch(run.review);
}
  const examDateInput=$('examDate');
  examDateInput.value=nextExamDate();
  examDateInput.onchange=()=>{
    if (!isExamDate(examDateInput.value)) {
      const next=nextExamDate(examDateInput.value || undefined);
      examDateInput.value=next;
      $('notice').textContent='시험은 월·수·금에 열립니다. '+next+'로 이동했어요.';
    } else $('notice').textContent='';
    home();
  };
  $('accent').onchange=updateVoice;
  $('voicePreview').onclick=async()=>{
    const button=$('voicePreview');
    const lang=$('accent').value;
    button.disabled=true;
    $('voiceFeedback').textContent='';
    try {
      const ok=await speak('careful',lang,()=>
        !$('home').hidden && $('accent').value===lang,undefined,demoRecording('careful',lang));
      if (!ok && !$('home').hidden) $('voiceFeedback').textContent='이 영어 음성을 재생할 수 없습니다.';
    } finally {button.disabled=false;}
  };
  globalThis.speechSynthesis?.addEventListener('voiceschanged',updateVoice);
  $('start').onclick=()=>currentAssignment && begin(currentAssignment);
  $('demo').onclick=()=>begin({date:$('examDate').value,version:0,synthetic:true,
    words:mockPhotos().flatMap(p=>p.words.map(w=>({...w,source:p.source,id:p.source+':'+w.number,
      rawMeaning:w.rawMeaning||'주의 깊은',answers:[w.rawMeaning||'주의 깊은']})))});
  $('importExam').onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const button=form.querySelector('button');
    const file=$('importFile').files[0];
    const password=$('importPassword');
    if(!file || file.size>151000){$('importStatus').textContent='올바른 시험 파일을 선택하세요.';return;}
    button.disabled=true;
    try {
      const item=await decryptExam(await file.arrayBuffer(),password.value);
      const cache=store.read('imported',{});
      cache[item.date]=item;
      store.write('imported',cache);
      $('examDate').value=item.date;
      form.reset();
      form.closest('details').open=false;
      $('notice').textContent='시험을 가져왔습니다. 시험 시작을 누르세요.';
      home();
    } catch (error) {$('importStatus').textContent=error.message;}
    finally {password.value='';button.disabled=false;}
  };
  $('restore').onclick=()=>{run=store.read('session',null);if(run) launch(run[run.active]);};
  document.getElementById('review').onclick=review;
  $('back').onclick=home;
  $('repeat').onclick=()=>{exam.retries=0;prompt();};
  $('spell').onclick=()=>prompt(true);
  $('unknown').onclick=()=>answer('모르겠어');
  $('appeal').onclick=$('appealDone').onclick=appeal;
  $('quit').onclick=()=>{pause();home();};
  $('pause').onclick=()=>{if(exam.state==='paused'){prompt();acquireWake();}else pause();};
  $('toggleManual').onclick=()=>{
    const form=$('manual');
    form.hidden=!form.hidden;
    $('toggleManual').setAttribute('aria-expanded',String(!form.hidden));
    if(!form.hidden && !$('answer').disabled) $('answer').focus();
  };
  $('manual').onsubmit=event=>{event.preventDefault();answer($('answer').value);$('answer').value='';};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && !$('test').hidden && exam.state!=='paused') pause();
  });
  window.addEventListener('pagehide',()=>{stopSpeech();releaseWake();save();});
  home();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});



