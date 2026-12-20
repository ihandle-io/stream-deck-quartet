'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
const {isMainThread,Worker,parentPort,workerData}=require('node:worker_threads');
const render=require('./render.cjs'),art=require('./art.cjs');
async function print({item,format,animate}){
 await render.init();
 const [label,w,h]=art.formats[format];
 const root=path.join(os.homedir(),'Pictures','Prism');
 const now=new Date().toISOString().replace(/[-:]/g,'').slice(0,15).replace('T','-');
 const name=[art.series[item.style],art.palettes[item.ink][0],label,now,randomUUID().slice(0,5)].join('-');
 const base=path.join(root,name);
 fs.mkdirSync(root,{recursive:true});
 const write=(ext,bytes)=>{fs.writeFileSync(base+'.'+ext,bytes,{flag:'wx'});return base+'.'+ext};
 if(!animate){
   const svg=art.svg(art.makeArt(item,w/h),w,h);
   const png=render.raster(svg);
   const source=write('svg',svg);
   const image=write('png',png);
   return {image,source};
 }
 const {GIFEncoder,quantize,applyPalette}=require('./gifenc.cjs');
 const encoder=GIFEncoder();
 const K=960/Math.max(w,h),width=Math.round(w*K),height=Math.round(h*K);
 let palette;
 for(let i=0;i<48;i++){
   const pic={...item,phase:(item.phase+i/3)%16};
   const pixels=render.raster(art.svg(art.makeArt(pic,width/height),width,height),true);
   if(!palette)palette=quantize(pixels,256);
   const indexed=applyPalette(pixels,palette);
   encoder.writeFrame(indexed,width,height,{palette:i===0?palette:undefined,repeat:0,delay:80});
 }
 encoder.finish();
 return {image:write('gif',encoder.bytes())};
}
if(!isMainThread){
 print(workerData).then(value=>parentPort.postMessage(value)).catch(e=>{throw e});
}
function run(item,format,animate=false){
 return new Promise((resolve,reject)=>{
   const w=new Worker(__filename,{workerData:{item,format,animate}});
   w.once('message',resolve);w.once('error',reject);w.once('exit',()=>reject(Error('Renderer exited without a file')));
 });
}
module.exports={run};
