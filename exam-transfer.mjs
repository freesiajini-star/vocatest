import {publishable,sources} from './core.mjs';
const encoder=new TextEncoder();
const magic=encoder.encode('VOCATEST1');
const iterations=600_000;
function sameBytes(a,b){return a.every((value,index)=>value===b[index]);}
function checked(item) {
  if (!item || typeof item.date!=='string' || !Number.isSafeInteger(item.version) || item.version<1 ||
      !Array.isArray(item.words) || item.words.length!==60 ||
      ![1,3,5].includes(new Date(item.date+'T00:00:00Z').getUTCDay())) throw Error('시험 파일의 날짜, 버전 또는 문항 수를 확인하세요.');
  const groups=Object.fromEntries(sources.map(source=>{
    const words=item.words.filter(w=>w?.source===source).map(w=>({...w,verified:true}));
    const from=Math.min(...words.map(w=>w.number));
    return [source,{from,to:from+29,confirmed:true,words}];
  }));
  return {date:item.date,version:item.version,synthetic:item.synthetic===true,words:publishable({date:item.date,groups})};
}
async function secret(password,salt,usage) {
  if (password.length<12 || password.length>200) throw Error('암호를 12~200자로 입력하세요.');
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},material,
    {name:'AES-GCM',length:256},false,[usage]);
}
export async function encryptExam(item,password) {
  const data=encoder.encode(JSON.stringify(checked(item)));
  if(data.length>150_000) throw Error('시험 파일이 너무 큽니다.');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await secret(password,salt,'encrypt');
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:magic},key,data));
  const result=new Uint8Array(magic.length+salt.length+iv.length+encrypted.length);
  result.set(magic);
  result.set(salt,magic.length);
  result.set(iv,magic.length+salt.length);
  result.set(encrypted,magic.length+salt.length+iv.length);
  return result;
}
export async function decryptExam(input,password) {
  const bytes=new Uint8Array(input);
  const start=magic.length;
  if(bytes.length<start+44 || bytes.length>151_000 || !sameBytes(magic,bytes)) throw Error('Voca Test 시험 파일을 선택하세요.');
  const salt=bytes.slice(start,start+16);
  const iv=bytes.slice(start+16,start+28);
  const key=await secret(password,salt,'decrypt');
  let decoded;
  try {
    decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:magic},key,bytes.slice(start+28));
  } catch {
    throw Error('암호가 맞지 않거나 파일이 손상되었습니다.');
  }
  return checked(JSON.parse(new TextDecoder().decode(decoded)));
}
