const syn = globalThis.speechSynthesis;
export function pickVoice(lang) {
  const requested = lang.toLowerCase();
  const family = requested.split('-')[0];
  const voices = (syn?.getVoices() || []).filter(v=>v.lang.toLowerCase().split(/[-_]/u)[0]===family);
  const accent = v=>v.lang.toLowerCase().replace('_','-')===requested;
  return voices.find(v=>accent(v) && /natural|premium|enhanced|neural/iu.test(v.name)) ||
    voices.find(accent) || voices.find(v=>/natural|premium|enhanced|neural/iu.test(v.name)) || voices[0];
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
function playRecording(path,valid,onStart) {
  return new Promise(resolve=>{
    const player=new Audio(path);
    const finish=ok=>{
      clearTimeout(timer);
      player.onplaying=player.onended=player.onerror=null;
      if (speaking===finish) speaking=undefined;
      player.pause();
      resolve(ok);
    };
    const timer=setTimeout(()=>finish(false),9000);
    speaking=finish;
    player.onplaying=()=>{if(valid()) onStart(performance.now());};
    player.onended=()=>finish(true);
    player.onerror=()=>finish(false);
    player.play().catch(()=>finish(false));
  });
}
export async function speak(text,lang,valid,onStart=()=>{},recording) {
  if (mic) {
    const closed = await new Promise(resolve=>{
      const timeout = setTimeout(()=>resolve(false),2200);
      mic.done.then(()=>{clearTimeout(timeout);resolve(true);});
    });
    if (!closed) return false;
  }
  if (!valid()) return false;
  if (recording && globalThis.Audio) {
    const played=await playRecording(recording,valid,onStart);
    if (played || !valid()) return played;
  }
  if (!syn || !globalThis.SpeechSynthesisUtterance) return false;
  const voice=pickVoice(lang);
  if (lang.startsWith('en-') && !voice) return false;
  return new Promise(resolve=>{
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang=lang;
    if (voice) utterance.voice=voice;
    utterance.rate=lang.startsWith('en-') ? 1 : .94;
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

