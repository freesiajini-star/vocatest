const syn = globalThis.speechSynthesis;
export function pickVoice(lang) {
  const voices = syn?.getVoices() || [];
  return voices.find(v=>v.lang.toLowerCase()===lang.toLowerCase()) ||
    voices.find(v=>v.lang.toLowerCase().startsWith(lang.slice(0,2)));
}
let speaking;
let mic;
export function stopSpeech() {
  speaking?.(false);
  syn?.cancel();
  if (mic && !mic.stopping) {
    mic.stopping=true;
    try { mic.rec.abort(); } catch { /* Wait for the existing recognition to end. */ }
  }
}
export async function speak(text,lang,valid,onStart=()=>{}) {
  if (mic) {
    const closed = await new Promise(resolve=>{
      const timeout = setTimeout(()=>resolve(false),2200);
      mic.done.then(()=>{clearTimeout(timeout);resolve(true);});
    });
    if (!closed) return false;
  }
  if (!valid() || !syn || !globalThis.SpeechSynthesisUtterance) return false;
  return new Promise(resolve=>{
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang=lang;
    const voice=pickVoice(lang);
    if (voice) utterance.voice=voice;
    utterance.rate=.94;
    const finish=ok=>{
      clearTimeout(timer);
      if (speaking===finish) speaking=undefined;
      resolve(ok);
    };
    const timer=setTimeout(()=>{finish(false);syn.cancel();},25000);
    speaking=finish;
    utterance.onstart=()=>{if (valid()) onStart(performance.now());};
    utterance.onend=()=>finish(true);
    utterance.onerror=()=>finish(false);
    try { syn.speak(utterance); } catch { finish(false); }
  });
}
export function listen(onResult,onFailure) {
  const Recognition=globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Recognition || mic) {onFailure('unavailable');return;}
  const rec=new Recognition();
  rec.lang='ko-KR';
  rec.interimResults=false;
  rec.maxAlternatives=1;
  const slot={rec,stopping:false};
  mic=slot;
  let finished;
  slot.done=new Promise(resolve=>finished=resolve);
  let speechEnd;
  let delivered=false;
  function close() {
    clearTimeout(timer);
    if (mic===slot) mic=undefined;
    finished();
  }
  const timer=setTimeout(()=>{
    if (!slot.stopping && !delivered) {delivered=true;stopSpeech();onFailure('no-speech');}
  },30000);
  rec.onspeechend=()=>speechEnd=performance.now();
  rec.onresult=event=>{
    const result=event.results[event.resultIndex ?? 0];
    if (delivered || slot.stopping || !result?.isFinal) return;
    delivered=true;
    const {transcript,confidence}=result[0];
    onResult(transcript,confidence,speechEnd,performance.now());
  };
  rec.onerror=event=>{
    if (delivered || slot.stopping) return;
    delivered=true;
    onFailure(event.error);
  };
  rec.onend=()=>{
    close();
    if (!delivered && !slot.stopping) onFailure('no-speech');
  };
  try { rec.start(); } catch {close();onFailure('unavailable');}
}

