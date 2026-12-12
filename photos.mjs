import {validatePhoto} from './core.mjs';
export {mockPhotos,syntheticPhoto} from './demo-data.mjs';
export async function analyzePhoto(file, {url,token,signal}) {
  const response = await fetch(url,{method:'POST',body:file,signal,headers:{
    Authorization:'Bearer '+token,'Content-Type':file.type
  }});
  if (response.status === 429) throw Error('분석 한도에 도달했습니다. 나중에 다시 시도하세요.');
  if (!response.ok) throw Error('사진 분석 실패 ('+response.status+')');
  return validatePhoto(await response.json());
}
