'use strict';
const fs=require('node:fs'),path=require('node:path');
const {deflateSync,crc32}=require('node:zlib');
const r=require('./resvg.cjs');
const a=require('./art.cjs');
const T=120,W=T*8,H=T*4;
let initialized;
function init(){return initialized??=r.initWasm(fs.readFileSync(path.join(__dirname,'index_bg.wasm')))}
function raster(markup,raw=false){
 const rsvg=new r.Resvg(markup);
 try{
   const img=rsvg.render();
   try{return raw?img.pixels:Buffer.from(img.asPng())}
   finally{img.free()}
 }finally{rsvg.free()}
}
function chunk(type,buf){
  const b=Buffer.alloc(buf.length+12);
  b.writeUInt32BE(buf.length);b.write(type,4);buf.copy(b,8);
  b.writeUInt32BE(crc32(b.subarray(4,b.length-4)),b.length-4);
  return b;
}
const head=Buffer.alloc(13);head.writeUInt32BE(T);head.writeUInt32BE(T,4);head[8]=8;head[9]=2;
const start=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head)]);
const end=chunk('IEND',Buffer.alloc(0));
function tile(source,col,row) {
  const b=Buffer.allocUnsafe(T*(1+T*3));
  let j=0;
  for(let y=0;y<T;y++){
    const i=((y+row*T)*W+col*T)*3;
    b[j++]=1;
    b[j++]=source[i];b[j++]=source[i+1];b[j++]=source[i+2];
    for(let k=i+3;k<i+T*3;k++) b[j++]=source[k]-source[k-3];
  }
  return Buffer.concat([start,chunk('IDAT',deflateSync(b,{level:1})),end]).toString('base64');
}

function thumbnail(item,active){
 const extra=(active?'<path d="M288 355H512" stroke="#120E18" stroke-width="18" stroke-linecap="round"/><path d="M288 355H512" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round"/>':'')+
  (item.pin?'<g transform="translate(530 67)"><circle r="50" fill="#201C2B"/><path fill="#FFE971" d="M-25-10L-7-10L0-28L7-10L25-10L12 3L17 23L0 12L-17 23L-12 3Z"/></g>':'');
 return raster(a.svg(a.makeArt(item,1)+extra,144,144)).toString('base64');
}
function tiles(art,format=0){
 const [,w,h]=a.formats[format],x=400-200*w/h;
 let mask='';
 if(format!==0){
   mask='<path d="M0 0h'+x+'v400H0ZM800 0h-'+x+'v400H800Z" fill="#161121" opacity=".72"/>'+
   '<path d="M'+x+' 0V400M'+(800-x)+' 0V400" fill="none" stroke="#FFF8EC" stroke-width="1.7" stroke-dasharray="7 6"/>';
 }
 const pixels=raster(a.svg(art+mask,W,H),true);
 const color=Buffer.allocUnsafe(W*H*3);
 for(let i=0,j=0;i<pixels.length;i+=4){color[j++]=pixels[i];color[j++]=pixels[i+1];color[j++]=pixels[i+2]}
 return Array.from({length:32},(_,i)=>tile(color,i%8,i>>3));
}
function proof(item,format,body){
 const [label,w,h]=a.formats[format];
 const f=1200/Math.max(w,h);
 const png=raster(a.svg(item.style===3?a.makeArt(item,w/h):body,Math.round(w*f),Math.round(h*f))).toString('base64');
 return {png,title:'Prism   /   '+a.series[item.style]+'   ·   '+a.palettes[item.ink][0]+'   /   '+label+'   '+w+' × '+h};
}
class Frames{
 constructor(){this.grid=[];this.index=[];this.proofKey=''}
 draw(s){
   const spec=JSON.stringify(s.item)+'|'+s.format;
   if(s.grid){
     for(let i=0;i<32;i++){
       const k=JSON.stringify(s.sheet[i])+'|'+(i===s.slot);
       if(this.index[i]!==k){
         this.grid[i]=thumbnail(s.sheet[i],i===s.slot);this.index[i]=k;
       }
     }
   }
   if((!s.grid||s.proof)&&this.spec!==spec){
     this.body=a.makeArt(s.item);
     this.tiles=tiles(this.body,s.format);
     this.spec=spec;
   }
   if(!s.proof)this.proofKey='';
   let preview=null;
   if(s.proof&&this.proofKey!==spec){
     preview=proof(s.item,s.format,this.body);this.proofKey=spec;
   }
   return {images:s.grid?this.grid:this.tiles,preview};
 }
}
module.exports={init,raster,tiles,thumbnail,proof,Frames};
