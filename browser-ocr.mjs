import {regionsFor,rowsFromOcr} from './ocr-layout.mjs?v=3';
import {validatePhoto} from './core.mjs';

const toolkit='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist';
let currentWorker;
async function tool(status) {
  if (!currentWorker) {
    status('영어·한국어 인식 자료를 불러오는 중입니다.');
    currentWorker=import(toolkit+'/tesseract.esm.min.js').then(({default:engine})=>engine.createWorker(['eng','kor'],1,{
      workerPath:toolkit+'/worker.min.js',
      corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
      errorHandler:()=>{}
    }));
    currentWorker=currentWorker.catch(error=>{currentWorker=undefined;throw error;});
  }
  return currentWorker;
}
const centerSize=(w,h,angle)=>angle%180 ? [h,w] : [w,h];
function canvasFor(image,angle) {
  const [width,height]=centerSize(image.width,image.height,angle);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,3000/Math.max(width,height));
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.rotate(angle*Math.PI/180);
  ctx.scale(scale,scale);
  ctx.drawImage(image,-image.width/2,-image.height/2);
  return canvas;
}
export function browserLines(blocks, tile, region) {
  const groups=(blocks || []).flatMap(block=>block.paragraphs || []).flatMap(p=>p.lines || []);
  return groups.map(line=>({region:region.id,words:line.words.filter(w=>w.text && w.bbox).map(({text,bbox:b})=>({
    text,box:[(tile.x+b.x0)/tile.width,(tile.y+b.y0)/tile.height,
      (b.x1-b.x0)/tile.width,(b.y1-b.y0)/tile.height]
  }))}));
}
async function scan(file,options,status) {
  let canvas;
  try {
    const bitmap=await createImageBitmap(file);
    try {canvas=canvasFor(bitmap,options.rotation);}
    finally {bitmap.close();}
  } catch {
    const url=URL.createObjectURL(file);
    try {
      const img=new Image();
      img.src=url;
      await img.decode();
      canvas=canvasFor(img,options.rotation);
    } catch {
      throw new DOMException('이 사진 형식을 열 수 없습니다. JPG 또는 PNG로 저장해 다시 선택하세요.','UnsupportedPhoto');
    } finally {URL.revokeObjectURL(url);}
  }
  const worker=await tool(status);
  const regions=regionsFor(options.layout);
  const lines=[];
  for (const [index,region] of regions.entries()) {
    status('이 휴대폰에서 사진을 읽는 중입니다. '+(index+1)+' / '+regions.length);
    const tile=document.createElement('canvas');
    const x=Math.floor(region.x*canvas.width),y=Math.floor(region.y*canvas.height);
    tile.width=Math.min(canvas.width-x,Math.round(region.w*canvas.width));
    tile.height=Math.min(canvas.height-y,Math.round(region.h*canvas.height));
    tile.getContext('2d').drawImage(canvas,x,y,tile.width,tile.height,0,0,tile.width,tile.height);
    try {
      const {data}=await worker.recognize(tile,{}, {blocks:true,text:false});
      lines.push(...browserLines(data.blocks,{x,y,width:canvas.width,height:canvas.height},region));
    } finally {tile.width=tile.height=0;}
  }
  canvas.width=canvas.height=0;
  return validatePhoto(rowsFromOcr(lines,options));
}
let busy=false;
export async function browserOcr(file,options,status) {
  if (busy) throw Error('다른 사진을 읽고 있습니다.');
  if (file.size>20*1024*1024) throw Error('20MB 이하 사진을 선택하세요.');
  busy=true;
  let timer;
  try {
    return await Promise.race([scan(file,options,status),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('사진 인식 시간이 초과됐습니다. 사진을 나눠 다시 시도하세요.')),120000);
    })]);
  } catch (error) {
    if(error.name==='UnsupportedPhoto') throw error;
    const previous=currentWorker;
    currentWorker=undefined;
    previous?.then(worker=>worker.terminate()).catch(()=>{});
    throw Error('사진을 읽지 못했습니다. 인터넷 연결을 확인하고 JPG·PNG로 다시 시도하거나 항목을 직접 입력하세요.');
  } finally {
    clearTimeout(timer);
    busy=false;
  }
}


