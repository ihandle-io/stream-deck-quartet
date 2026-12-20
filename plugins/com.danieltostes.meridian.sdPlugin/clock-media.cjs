'use strict';
// Alpha masks in the same 120 px coordinate system as the skyline. The
// animation remains visible behind the buttons, even during daylight.
const {T,W}=require('./clock-png.cjs');
const {svg,txt}=require('./faces.cjs');
const actions=['info','previous','playpause','next','repeat'];
const frost=[242,250,255],blue=[145,209,255],ink=[19,31,73],mint=[121,255,210];
const cache=new Map();
function mask(key,draw){
 if(cache.has(key))return cache.get(key);
 const pixels=[];
 // A small supersampled vector canvas, rasterized once per glyph and state.
 function shape(x0,y0,x1,y1,color,test){
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
   let hits=0;
   for(let j=0;j<3;j++)for(let i=0;i<3;i++)
    if(test(x+(i+.5)/3,y+(j+.5)/3))hits++;
   if(hits)pixels.push([(y*W+x)*3,color,hits/9]);
  }
 }
 function line(x,y,u,v,r,c){
  const a=u-x,b=v-y;
  shape(Math.floor(Math.min(x,u)-r),Math.floor(Math.min(y,v)-r),Math.ceil(Math.max(x,u)+r),Math.ceil(Math.max(y,v)+r),c,(px,py)=>{
   const t=Math.max(0,Math.min(1,((px-x)*a+(py-y)*b)/(a*a+b*b||1)));
   return (px-x-a*t)**2+(py-y-b*t)**2<=r*r;
  });
 }
 draw(line,shape);
 cache.set(key,pixels);return pixels;
}
function glyph(i,media,now){
 if(i===0){
  const phase=media.playing?Math.floor(now/250)%12:-1;
  return mask('wave'+phase+!!media.info,line=>{
   for(let j=0;j<9;j++){
    const h=phase<0?[7,15,25,31,19,9,17,22,13][j]:5+26*Math.abs(Math.sin(phase*Math.PI/12+j*.67));
    line(24+9*j,60-h,24+9*j,60+h,2.8,media.info?mint:blue);
   }
  });
 }
 if(i===1||i===3)return mask(i,(line,shape)=>{
  const stop=i===1?38:82;
  line(stop,40,stop,80,4.7,frost);
  shape(42,38,78,82,frost,(x,y)=>Math.abs(y-60)<(i===1?x-42:78-x)*.61);
 });
 if(i===2)return mask('play'+!!media.playing,(line,shape)=>{
  line(60,60,60,60,37,frost);
  if(media.playing){line(52,46,52,74,4.5,ink);line(68,46,68,74,4.5,ink)}
  else shape(50,41,80,79,ink,(x,y)=>Math.abs(y-60)<(80-x)*.63);
 });
 return mask('repeat'+media.repeat,(line,shape)=>{
  const c=media.repeat==='one'||media.repeat==='all'?mint:frost;
  for(const d of [-1,1]){
   const seg=(x,y,u,v)=>line(60+d*x,60+d*y,60+d*u,60+d*v,3.2,c);
   seg(-25,-6,-25,-1);
   for(let j=0;j<8;j++){
    const x=t=>-13-12*Math.cos(t*Math.PI/16),y=t=>-6-12*Math.sin(t*Math.PI/16);
    seg(x(j),y(j),x(j+1),y(j+1));
   }
   seg(-13,-18,23,-18);seg(14,-27,23,-18);seg(14,-9,23,-18);
  }
  if(media.repeat==='one'){line(61,53,61,67,2.4,c);line(56,57,61,53,2.4,c)}
 });
}
function overlay(a,now,media,used){
 for(let i=0;i<5;i++){
  const base=(2*T*W+(2+i)*T)*3;
  used.add(20+i);
  const bg=i===4?[51,74,229]:[6,14,45];
  for(let y=0;y<T;y++){
   const alpha=i===4?.8+.14*y/T:.32+.5*Math.sin(Math.PI*y/(T*1.32));
   let idx=base+y*W*3;
   for(let x=0;x<T;x++)for(let k=0;k<3;k++,idx++)a[idx]+=(bg[k]-a[idx])*alpha;
  }
  for(const [offset,c,alpha] of glyph(i,media,now)){
   const j=base+offset;
   for(let k=0;k<3;k++)a[j+k]+=(c[k]-a[j+k])*alpha;
  }
 }
}
function infoPanels(panels,state){
 const clean=(s,n)=>{const x=Array.from(String(s||'').replace(/\s+/g,' ').trim());return x.length>n?x.slice(0,n-1).join('')+'…':x.join('')};
 const card=(label,value,accent)=>svg(txt(label,31,21,accent,178,100)+txt(clean(value,18),76,32,'#F3F7FF',180,100),'#101A3B',true);
 const status=state.playing==null?'Playback':state.playing?'Playing':'Paused';
 panels.splice(2,3,card(clean(state.player||'Player',16),status,'#96DDFF'),
  card(state.notice?'Player status':'Track',state.notice||state.title||'No track','#8DF6D3'),
  card('Repeat · '+(state.repeat||'–'),state.artist||'Artist –','#D5C2FF'));
}
module.exports={actions,overlay,infoPanels};
