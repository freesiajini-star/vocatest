import {encryptExam} from './exam-transfer.mjs';
import {sources,rangeCandidates,isExamDate,nextExamDate,publishable,planDates,selectRange,validatePhoto} from './core.mjs';
import {mockPhotos} from './photos.mjs';
const $ = id => document.getElementById(id);
const names = {book:'단어장',paper:'유인물'};
const form = (label,type,value,change) => {
  const node = document.createElement('label');
  node.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  if (type === 'checkbox') input.checked = Boolean(value);
  else input.value = value ?? '';
  input.onchange = () => change(type === 'checkbox' ? input.checked : type === 'number' ? input.valueAsNumber : input.value);
  node.append(input);
  return node;
};
const button = (label,action) => {
  const el = document.createElement('button');
  el.textContent = label;
  el.onclick = action;
  return el;
};
const group = () => ({from:null,to:null,confirmed:false,words:[]});
export function setupAdmin(store,{mobileOcr}={}) {
  const drafts = store.read('drafts', {});
  const published = store.read('published', {});
  let {photos,synthetic:syntheticBatch} = store.read('analysis',{photos:[],synthetic:false});
  let previews = [];
  const previewPanels = new Map();
  let anchor = store.read('anchor',{date:'',book:null,paper:null});
  const catalog = store.read('catalog',{book:[],paper:[]});
  const range = $('day');
  range.value = nextExamDate();
  const current = () => drafts[range.value] ??= {date:range.value,groups:{book:group(),paper:group()}};
  const status = message => $('adminStatus').textContent = message;
  function attempt(fn) { try { fn(); } catch (error) { status(error.message); } }
  function persist() { store.write('drafts',drafts); }
  function saveCatalog() { store.write('catalog',catalog); }
  function clearPreviews() {
    previews.forEach(URL.revokeObjectURL);
    previews = [];
    previewPanels.clear();
    $('previews').replaceChildren();
    $('files').value = $('camera').value = '';
  }
  for (const id of ['files','camera']) $(id).onchange = event => {
    const files=Array.from(event.target.files);
    if (!files.length) return;
    event.target.value='';
    if (mobileOcr) {
      photos=photos.filter(p=>!p.syntheticBatch);
      syntheticBatch=false;
      for (const source of sources) {
        const g=current().groups[source];
        const retained=g.words.filter(w=>!w.synthetic);
        if(retained.length!==g.words.length) {
          g.words=retained;
          g.confirmed=false;
          if(!retained.length){g.from=null;g.to=null;}
        }
        catalog[source]=catalog[source].filter(w=>!w.synthetic);
      }
      $('photoClasses')?.remove();
      attempt(()=>{store.write('analysis',{photos,synthetic:false});persist();saveCatalog();});
      render();
    }
    status(files.length+'장 선택됨. 사진 종류와 방향을 확인하고 사진 읽기를 누르세요.');
    for (const file of files) {
      const url = URL.createObjectURL(file);
      previews.push(url);
      const panel = document.createElement('details');
      panel.open=true;
      const title = document.createElement('summary');
      title.textContent = file.name;
      const photoStatus=document.createElement('p');
      photoStatus.className='assignment';
      photoStatus.setAttribute('role','status');
      photoStatus.textContent='사진 선택 완료 · 인식 대기';
      const report=message=>{photoStatus.textContent=message;status(message);};
      previewPanels.set(url,panel);
      const area = document.createElement('div');
      area.className = 'preview';
      const photo = new Image();
      photo.alt = '원본 교재 사진';
      photo.src = url;
      area.append(photo);
      let angle = 0;
      const layout = document.createElement('select');
      layout.setAttribute('aria-label','사진 종류');
      for (const [key,name] of [['paper','유인물 두 열'],['single','단어장 한 쪽'],['spread','단어장 펼친 두 쪽']]) {
        layout.add(new Option(name,key));
      }
      let page = previews.length;
      const analyze = button('이 사진 읽기',async()=>{
        const targetDate=range.value;
        if (!Number.isInteger(page) || page<1) {report('사진의 쪽 번호를 입력하세요.');return;}
        analyze.disabled=true;
        report('사진 인식을 시작합니다…');
        try {
          const options={layout:layout.value,page,rotation:angle%360};
          let result;
          if(mobileOcr) result=await mobileOcr(file,options,report);
          else {
            const query=new URLSearchParams(options);
            const response=await fetch('./admin/ocr?'+query,{method:'POST',body:file,
              headers:{'X-Word-Check-Admin':'ocr'},signal:AbortSignal.timeout(95000)});
            result=await response.json();
            if (!response.ok) throw Error(result.error || '사진 인식 실패');
          }
          if (targetDate!==range.value || !previewPanels.has(url)) throw Error('선택한 시험 날짜나 사진이 바뀌었습니다. 다시 실행하세요.');
          const recognized=validatePhoto(result);
          if (!recognized.words.length) throw Error('번호와 영단어를 함께 찾지 못했습니다. 방향을 확인하거나 사진을 나눠 다시 찍어 주세요.');
          const retained=photos.filter(old=>!old.localOcrId || old.localOcrId!==url);
          const manual=retained.filter(old=>!old.syntheticBatch);
          loadPhotos([...manual,{...recognized,localOcrId:url,photoLabel:file.name}],false);
          report(recognized.words.length+'개 후보를 가져왔습니다. 번호, 영단어, 뜻, 행과 열을 원본과 확인하세요. 날짜·색·괄호는 직접 확인하세요.');
        } catch (error) {report(error.message);}
        finally {analyze.disabled=false;}
      });
      analyze.className='primary';
      panel.append(title,photoStatus,button('90° 회전',()=>photo.style.setProperty('--angle',(angle+=90)+'deg')),
        button('확대 / 축소',()=>photo.classList.toggle('zoom')),area,layout,
        form('첫 쪽 번호 (유인물은 앞쪽부터 1, 2 …)','number',page,value=>page=value),analyze);
      $('previews').append(panel);
    }
    $('previews').firstElementChild?.scrollIntoView({block:'nearest'});
  };
  function render() {
    const draft = current();
    $('publication').textContent = published[draft.date] ? '게시 버전 '+published[draft.date].version+' · 편집 내용은 다시 게시해야 적용됩니다.' : '게시 전';
    const session=store.read('session',null);
    const text=session?.date===draft.date && !session.synthetic
      ? '이 기기의 최초 시험 · '+session.first.index+'/'+session.first.words.length+
        ' 응답 · '+session.first.attempts.filter(a=>a.outcome).length+' 정답 · 버전 '+session.version
      : '아이 기기의 응시 기록 동기화는 연결 전입니다.';
    $('localProgress').textContent=text;
    const root = $('groups');
    root.replaceChildren();
    const reviewLinks=[];
    const refreshReadiness=()=>renderReadiness(draft,reviewLinks);
    for (const source of sources) {
      const field = document.createElement('fieldset');
      const heading = document.createElement('legend');
      heading.textContent = names[source];
      const g = draft.groups[source];
      const edit = (key,value) => {g[key]=value; g.confirmed=false; render();};
      field.append(heading,form('시작 번호','number',g.from,v=>edit('from',v)),form('끝 번호','number',g.to,v=>edit('to',v)));
      const selected = g.words.filter(w=>w.number >= g.from && w.number <= g.to);
      const total = document.createElement('p');
      const first = selected.find(w=>w.number===g.from);
      const last = selected.find(w=>w.number===g.to);
      total.textContent = selected.length+' / 30개 · '+(first?.english || '시작 미확인')+' → '+(last?.english || '끝 미확인');
      try { selectRange(g.words,g.from,g.to); } catch (error) { total.textContent+=' · '+error.message; }
      field.append(total);
      for (const c of rangeCandidates(photos,source,draft.date)) {
        field.append(button(c.from+'–'+c.to+' · '+[c.color,...c.issues].join(' / '),()=>{
          g.from=c.from; g.to=c.to; g.confirmed=false; render();
        }));
      }
      field.append(form('이 날짜의 시작과 끝을 확인함','checkbox',g.confirmed,v=>g.confirmed=v));
      const rows = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = '전체 목록 검토 · '+g.words.length+'개';
      rows.append(title,button('항목 직접 추가',()=>{
        g.words.push({number:g.from,page:1,row:1,col:1,english:'',rawMeaning:'',answers:[],issues:[],verified:false});
        render();
      }));
      for (const w of [...g.words].sort((a,b)=>Number(a.verified)-Number(b.verified)||a.number-b.number)) {
        const item = document.createElement('details');
        const label = document.createElement('summary');
        label.textContent = (w.verified?'확인 · ':'미확인 · ')+w.number+' '+w.english+' '+(w.issues||[]).join(' / ');
        const verified = form('원본과 채점용 뜻을 확인함','checkbox',w.verified,v=>{
          w.verified=v;
          label.textContent=(v?'확인 · ':'미확인 · ')+w.number+' '+w.english;
          const base = catalog[source].find(row => row.number === w.number);
          if (v && base) Object.assign(base,structuredClone(w));
          if (v && !base) catalog[source].push(structuredClone(w));
          refreshReadiness();
        });
        const update = (key,value)=>{
          w[key]=value; w.verified=false; verified.querySelector('input').checked=false;
          label.textContent='미확인 · '+w.number+' '+w.english;
          refreshReadiness();
        };
        item.append(label,...[['번호','number','number'],['쪽','number','page'],['행','number','row'],['열','number','col'],
          ['영단어','text','english'],['원문 뜻','text','rawMeaning']]
          .map(([name,type,key])=>form(name,type,w[key],v=>update(key,v))),
          form('허용하는 뜻만 슬래시로 구분','text',w.answers?.join(' / '),v=>update('answers',v.split('/').map(a=>a.trim()).filter(Boolean))),
          verified,button('이 초안에서 항목 제거',()=>{g.words.splice(g.words.indexOf(w),1);render();}));
        const panel=previewPanels.get(w.photoId);
        if (panel) {
          const image=panel.querySelector('img');
          const crop=document.createElement('img');
          crop.alt='이 단어가 있는 원본 부분';
          crop.className='review-crop';
          const photo=photos.find(p=>p.id===w.photoId);
          const draw=()=>{
            if (!image.naturalWidth) return;
            crop.src=makeCrop(image,w.box,photo?.rotation || 0);
          };
          item.addEventListener('toggle',()=>{if(item.open && !crop.src) draw();});
          image.addEventListener('load',()=>{if(item.open) draw();},{once:true});
          item.insertBefore(crop,label.nextSibling);
          crop.after(button('원본 확대',()=>{panel.open=true;panel.scrollIntoView({block:'start'});}));
        }
        const open=()=>{
          rows.open=true;
          item.open=true;
          label.focus({preventScroll:true});
          item.scrollIntoView({block:'start'});
        };
        reviewLinks.push({source,w,open});
        const next=button('확인 후 다음',()=>{
          if (!w.english.trim() || !w.rawMeaning.trim() || !w.answers?.length) {
            status('영단어, 원문 뜻, 채점용 답을 입력하세요.');return;
          }
          const control=verified.querySelector('input');
          if(!control.checked){control.checked=true;control.dispatchEvent(new Event('change'));}
          const pending=reviewLinks.find(link=>needsReview(draft,link));
          if (pending && pending.w!==w) { item.open=false;pending.open(); }
          else status('남은 항목과 범위의 검수 상태를 확인하세요.');
        });
        next.className='primary';
        item.append(next);
        rows.append(item);
      }
      field.append(rows);
      root.append(field);
    }
    refreshReadiness();
  }
  const schedule = document.createElement('fieldset');
  schedule.className = 'schedule';
  schedule.innerHTML = '<legend>월·수·금 시험 목록</legend><p>기준일과 첫 번호로 8회분을 제안합니다. 날짜별 수정은 해당 날짜 초안에서 할 수 있습니다.</p>';
  if (!anchor.date) anchor.date=range.value;
  const dates = document.createElement('div');
  dates.className = 'schedule-results';
  schedule.append(form('기준 시험일','date',anchor.date || range.value,v=>anchor.date=v),
    form('단어장 첫 번호','number',anchor.book,v=>anchor.book=v),
    form('유인물 첫 번호','number',anchor.paper,v=>anchor.paper=v),
    button('날짜별 목록 만들기',()=>attempt(()=>{
      planDates(anchor);
      store.write('anchor',anchor);
      renderDates();
    })),dates);
  const setup=document.createElement('details');
  setup.className='schedule-setup';
  const setupTitle=document.createElement('summary');
  setupTitle.textContent='시험 범위 설정';
  setup.append(setupTitle,schedule);
  $('readiness').before(dates,setup);
  function renderDates() {
    dates.replaceChildren();
    if (!anchor.date || !anchor.book || !anchor.paper) {
      let day=nextExamDate();
      for(let i=0;i<3;i++){
        const value=day;
        const tab=button(formatExamDay(value),()=>{range.value=value;render();renderDates();});
        tab.dataset.date=value;
        tab.setAttribute('aria-pressed',String(value===range.value));
        dates.append(tab);
        const next=new Date(value+'T00:00:00Z');
        next.setUTCDate(next.getUTCDate()+1);
        day=nextExamDate(next.toISOString().slice(0,10));
      }
      return;
    }
    for (const plan of planDates(anchor)) {
      const line = document.createElement('div');
      const summary = sources.map(s=>{
        const edited = drafts[plan.date]?.groups[s];
        const {from,to} = edited?.from && edited?.to ? edited : plan.groups[s];
        const count = new Set(catalog[s].filter(w=>w.number>=from && w.number<=to && w.verified).map(w=>w.number)).size;
        return names[s]+' '+from+'–'+to+' ('+count+'/30 확인)';
      }).join(' · ');
      const dateButton=button(formatExamDay(plan.date),()=>attempt(()=>{
        const existed = Boolean(drafts[plan.date]);
        range.value=plan.date;
        const draft=current();
        for (const s of sources) {
          const g=draft.groups[s];
          if (!existed || g.from == null || g.to == null) Object.assign(g,plan.groups[s]);
          const existing = new Set(g.words.map(w=>w.number));
          const available = catalog[s].flatMap(w=>w.number>=g.from&&w.number<=g.to ? [w] : []);
          const batch = photos.filter(p=>p.source===s).flatMap(p=>p.words.map(w=>({...w,photoId:p.id,detectedNumber:w.number})))
            .filter(w=>w.number>=g.from&&w.number<=g.to);
          const known = new Set(available.map(w=>w.number));
          const imported = batch.filter(w=>!known.has(w.number)).map(w=>({...w,answers:[],verified:false,imported:true,synthetic:syntheticBatch}));
          g.words.push(...structuredClone([...available,...imported].filter(w=>!existing.has(w.number))));
        }
        persist(); render();renderDates();
      }));
      dateButton.dataset.date=plan.date;
      dateButton.setAttribute('aria-label',plan.date+' · '+summary);
      dateButton.title=summary;
      dateButton.setAttribute('aria-pressed',String(range.value===plan.date));
      line.append(dateButton);
      dates.append(line);
    }
  }
  $('discard').onclick = clearPreviews;
  function loadPhotos(nextPhotos,synthetic) {
    photos = nextPhotos.map(photo=>({...photo,id:photo.localOcrId || photo.id || crypto.randomUUID(),syntheticBatch:synthetic}));
    syntheticBatch = synthetic;
    store.write('analysis',{photos,synthetic});
    const target=current();
    const mapping=document.createElement('div');
    const apply=()=>{
      for (const s of sources) {
        const g = target.groups[s];
        const reviewed=new Map(g.words.filter(w=>w.imported && w.verified)
          .map(w=>[w.photoId+':'+w.detectedNumber,w]));
        const words=photos.filter(p=>p.source===s).flatMap(p=>p.words.map(w=>
          reviewed.get(p.id+':'+w.number) || {...w,answers:[],verified:false,synthetic,imported:true,
            photoId:p.id,detectedNumber:w.number}));
        g.words = [...words,...g.words.filter(w=>!w.imported)];
        g.confirmed = false;
      }
      render();
    };
    photos.forEach((photo,index)=>{
      const label=document.createElement('label');
      label.textContent=(photo.photoLabel || '사진 '+(index+1))+' 분류 · ';
      const select=document.createElement('select');
      for(const s of sources) select.add(new Option(names[s],s,s===photo.source,s===photo.source));
      select.onchange=()=>attempt(()=>{photo.source=select.value;store.write('analysis',{photos,synthetic});apply();});
      label.append(select);
      mapping.append(label);
    });
    $('photoClasses')?.remove();
    mapping.id='photoClasses';
    $('groups').before(mapping);
    apply();
    status('분석 목록을 가져왔습니다. 시작과 끝 및 원문을 검토하세요.');
  }
  $('mock').onclick = () => attempt(()=>loadPhotos(mockPhotos(),true));
  $('analysis').onchange = async event => {
    const file=event.target.files[0];
    if(!file) return;
    try {
      if(file.size>2_000_000) throw Error('분석 JSON은 2 MB 이하로 선택하세요.');
      const data=JSON.parse(await file.text());
      if(!Array.isArray(data) || !data.length || data.length>20) throw Error('사진 분석 배열을 확인하세요.');
      loadPhotos(data.map(validatePhoto),false);
    } catch(error) {status(error.message);}
    finally {event.target.value='';}
  };
  $('save').onclick = () => attempt(()=>{persist();saveCatalog();renderDates();status('이 기기에 초안을 저장했습니다.');});
  $('publish').onclick = async () => {
    const draft=current();
    const button=$('publish');
    try {
      if(!isExamDate(draft.date)) throw Error('시험일은 월·수·금입니다.');
      const words=publishable(draft);
      const synthetic=sources.some(s=>draft.groups[s].words.some(w=>w.synthetic));
      button.disabled=true;
      let item;
      if (mobileOcr) {
        item={date:draft.date,version:(published[draft.date]?.version||0)+1,synthetic,words};
      } else {
        const response=await fetch('./admin/published',{method:'POST',
          headers:{'Content-Type':'application/json','X-Word-Check-Admin':'publish'},
          body:JSON.stringify({date:draft.date,words,synthetic})});
        item=await response.json();
        if (!response.ok) throw Error(item.error || '게시하지 못했습니다.');
      }
      published[draft.date]=mobileOcr ? item : {date:item.date,version:item.version,synthetic:item.synthetic};
      store.write('published',published);
      persist();saveCatalog();clearPreviews();render();renderDates();
      status(mobileOcr?'이 기기에서 시험을 게시했습니다. 아이 기기로 시험 보내기를 열어 주세요.':'아이 시험 페이지에 게시했습니다.');
    } catch (error) {
      status(error.message);
    } finally {button.disabled=false;}
  };
  $('exportExam').onsubmit=async event=>{
    event.preventDefault();
    const submit=event.currentTarget.querySelector('button');
    const password=$('exportPassword');
    const date=range.value;
    submit.disabled=true;
    try {
      let assignment=published[date];
      if (!mobileOcr) {
        const response=await fetch('./assignments?date='+encodeURIComponent(date));
        if(!response.ok) throw Error('게시된 시험을 읽지 못했습니다.');
        assignment=await response.json();
      }
      if(!assignment) throw Error('이 날짜의 시험을 먼저 게시하세요.');
      const bytes=await encryptExam(assignment,password.value);
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
      const link=document.createElement('a');
      link.href=url;
      link.download=date+'.vocatest';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
      password.value='';
      status('암호화 시험 파일을 저장했습니다.');
    } catch (error) {status(error.message);}
    finally {submit.disabled=false;}
  };
  range.onchange = ()=>{
    if(!isExamDate(range.value)){range.value=nextExamDate(range.value || undefined);status('시험일은 월·수·금입니다. '+range.value+'로 이동했습니다.');}
    render();attempt(renderDates);
  };
  window.addEventListener('storage',event=>{if(event.key==='wordcheck-v2:session') render();});
  attempt(renderDates);
  render();
}







function formatExamDay(date) {
  return new Intl.DateTimeFormat('ko-KR',{timeZone:'UTC',month:'numeric',day:'numeric',weekday:'short'}).format(new Date(date+'T00:00:00Z'));
}
function needsReview(draft,{source,w}) {
  const {from,to}=draft.groups[source];
  return !w.verified && (!from || !to || w.number>=from && w.number<=to);
}
function renderReadiness(draft,links) {
  const panel=$('readiness');
  const title=document.createElement('h2');
  title.textContent='검수 현황';
  const counts=document.createElement('div');
  counts.className='review-counts';
  for (const source of sources) {
    const {words,from,to}=draft.groups[source];
    const selected=words.filter(w=>w.number>=from && w.number<=to);
    const unique=Map.groupBy(selected,w=>w.number);
    const count=[...unique.values()].filter(rows=>rows.length===1 && rows[0].verified).length;
    const entry=document.createElement('div');
    const tag=document.createElement('small');
    const total=document.createElement('strong');
    tag.textContent=names[source]+' · 검수 완료';
    total.textContent=count+' / 30';
    entry.append(tag,total);counts.append(entry);
  }
  const pending=links.filter(link=>needsReview(draft,link));
  const heading=document.createElement('h3');
  heading.textContent=pending.length?'확인할 항목 '+pending.length+'개': '시험 범위 확인';
  if(!pending.length) {
    const notes=document.createElement('p');
    notes.className='hint';
    const unresolved=sources.map(source=>{
      const g=draft.groups[source];
      try {selectRange(g.words,g.from,g.to);return g.confirmed?'':names[source]+' 범위를 확인하세요.';}
      catch(error){return names[source]+' · '+error.message;}
    }).filter(Boolean);
    notes.textContent=unresolved.join(' / ') || '검수한 자료를 게시할 수 있습니다.';
    const list=document.createElement('div');
    list.append(notes);
    panel.replaceChildren(title,counts,heading,list);
    return;
  }
  const list=document.createElement('div');
  list.className='review-list';
  for (const link of pending.slice(0,4)) {
    const {w,source}=link;
    const row=button(names[source]+' '+w.number+' · '+(w.english || '영단어 미확인')+'  ›',link.open);
    list.append(row);
  }
  if(pending.length>4) list.append(button('검수 계속',pending[0].open));
  panel.replaceChildren(title,counts,heading,list);
}
function makeCrop(image,box,rotation) {
  if (!box) return image.src;
  const {naturalWidth:w,naturalHeight:h}=image;
  const sideways=rotation%180!==0;
  const width=sideways?h:w;
  const height=sideways?w:h;
  const [x,y,bw,bh]=box;
  const left=Math.max(0,x-.045)*width;
  const right=Math.min(1,x+Math.max(bw,.34))*width;
  const top=Math.max(0,y-.038)*height;
  const bottom=Math.min(1,y+bh+.052)*height;
  const canvas=document.createElement('canvas');
  const ratio=Math.min(1,960/(right-left));
  canvas.width=Math.max(1,Math.round((right-left)*ratio));
  canvas.height=Math.max(1,Math.round((bottom-top)*ratio));
  const ctx=canvas.getContext('2d');
  if(!ctx)return image.src;
  ctx.scale(ratio,ratio);
  ctx.translate(width/2-left,height/2-top);
  ctx.rotate(rotation*Math.PI/180);
  ctx.drawImage(image,-w/2,-h/2);
  return canvas.toDataURL('image/jpeg',.85);
}


