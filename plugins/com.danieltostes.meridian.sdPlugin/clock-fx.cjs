'use strict';
// A single field of motion spans the 9 × 3 skyline. Clouds and lightning sit
// behind buildings. The river and near precipitation are drawn after them.
const {W}=require('./clock-png.cjs');
const cap=x=>Math.min(1,Math.max(0,x));
const wrap=(n,w)=>((n%w)+w)%w;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const hex=c=>'#'+c.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
const white=[239,250,255],ice=[164,224,255],pale=[191,216,248],blue=[44,61,97];
function tint(f,w){
 if(!w)return f;
 const fog=w.kind==='fog',cloud=w.cover;
 const k=cap(cloud*.75+w.rate*.22+(fog?.31:0));
 const day=[35,67,103],night=[8,18,40],storm=w.thunder;
 const top=mix(night,day,f.dawn*(.6+.4*f.noon));
 const layer=mix([31,42,78],storm?[70,81,120]:[112,147,178],f.dawn);
 let glow=mix([80,93,135],[192,213,225],f.dawn);
 if(storm)glow=mix(glow,blue,.56);
 if(fog||w.snow)glow=mix(glow,white,.25);
 const target=[top,mix(top,layer,.46),layer,glow,mix(layer,blue,.26),mix(top,night,.37),f.tint[6],pale];
 const tint=f.tint.map((c,i)=>mix(c,target[i],k*(i===3?.85:1)));
 return {...f,tint,top:hex(tint[0]),sky:hex(tint[1]),veiling:cap((cloud-.33)*1.6)};
}
function weatherLayer(f,w){
 if(!w)return;
 const fog=w.kind==='fog',day=f.dawn,cloud=w.cover,C=f.tint;
 const dark=w.thunder||w.rate>.67;
 let seed=873+f.i*49;
 const rand=range=>{seed=seed*16807%2147483647;return seed*range/2147483647};
 const speed=Math.sign(w.drift||1)*(1.6+Math.min(17,Math.abs(w.drift)*.42));
 const fill=mix([56,78,129],dark?[89,110,145]:[186,211,228],day);
 const edge=mix([125,161,205],mix(white,C[3],.38),day);
 const shade=mix(C[1],C[2],.24);
 // Scroll three continuous cloud silhouettes at different speeds.
 const cover=cap((cloud-.58)*2.8);
 const bands=Array.from({length:3},(_,n)=>{
  const depth=cover*(106-n*34),shape=new Int16Array(2048);
  const a=rand(7),b=rand(7);
  for(let x=0;x<2048;x++){
   const k=x*Math.PI/1024;
   shape[x]=Math.round(depth+21*Math.sin(5*k+a)+12*Math.cos(10*k+b)+9*Math.sin(19*k+b)+4*Math.cos(36*k+a)+2*Math.sin(57*k));
  }
  return {shape,color:mix(fill,shade,.33+.28*n),rim:mix(edge,fill,.5+n*.17)};
 });
 const puffs=Array.from({length:Math.ceil(cloud*13)},(_,n)=>{
   const width=Math.round(115+rand(100)+cloud*91),height=Math.round(14+rand(32)+16*cloud);
   const hills=Array.from({length:7},(_,j)=>[(j+1)/8,.1+rand(.14),.57+rand(.43)]);
   const top=[];
   for(let j=0;j<width;j++){
    const u=j/width;let h=0;
    for(const [x,r,scale] of hills)h=Math.max(h,Math.sqrt(Math.max(0,1-((u-x)/r)**2))*scale);
    top.push(Math.round(height*(.13+h*.87)*Math.sin(Math.PI*u)**.54));
   }
   const base=38+rand(74)+cloud*32;
   return {x:rand(W+430),y:Math.round(base),top,height,rate:.6+n%3*.45,body:mix(fill,shade,.09+cloud*.51+n%3*.06)};
 });
 const particles=Array.from({length:Math.ceil(88+w.rate*265)},()=>[rand(W),rand(388),rand(1),rand(6.28)]);
 const drops=Array.from({length:Math.ceil(13+28*w.rate)},()=>[rand(W),rand(1),rand(1)]);
 // One small branching bolt every few seconds with a slow fade. No screen flash.
 const bolts=Array.from({length:5},(_,k)=>{
  const segments=[];
  function branch(x,y,steps,scale){
   for(let j=0;j<steps;j++){
    const u=x+(rand(44)-24)*scale,v=y+(9+rand(15))*scale;
    segments.push([x,y,u,v,scale]);
    if(scale===1&&(j===2||j===5))branch(x,y,5,.52);
    x=u;y=v;
   }
  }
  branch([763,203,903,412,588][k]+rand(26),46+rand(34),10,1);
  return segments;
 });
 function back({time,paint,line}){
  if(cloud<.06)return;
  for(const p of puffs){
   if(cover>.5&&p.rate<1)continue;
   const left=wrap(p.x+time*speed*p.rate,W+430)-360;
   if(left>W||left+p.top.length<0)continue;
   for(let k=0;k<p.top.length;k++){
    const h=p.top[k];if(!h)continue;
    const x=left+k,alpha=.72+.23*cloud;
    for(let j=1;j<=h;j++)paint(x,p.y-j,p.body,alpha);
    paint(x,p.y-h,edge,.49-.22*cloud);
    if(h>4)paint(x,p.y-h+1,edge,.34-.16*cloud);
    if(h>6)paint(x,p.y-2,shade,.23);
    if(h>p.height*.35)paint(x,p.y+4,edge,.2);
   }
  }
  if(cover>0)for(let n=0;n<3;n++){
   const b=bands[n],dx=Math.round(time*speed*(.44+n*.3));
   for(let x=0;x<W;x++){
    const end=b.shape[(x-dx)&2047];
    for(let y=0;y<end;y++)paint(x,y,b.color,cover*.88);
    paint(x,end,b.rim,cover*.46);paint(x,end+1,b.rim,cover*.19);
   }
  }
  if(cover>.5)for(const p of puffs){
   if(p.rate>=1)continue;
   const left=wrap(p.x+time*speed*1.35,W+430)-360;
   const baseline=Math.floor(103+(p.y-76)*.62);
   const c=mix(fill,edge,.24);
   for(let j=0;j<p.top.length;j++){
    const h=Math.round(p.top[j]*.64),x=j+left;
    if(h<1||x<0||x>=W)continue;
    for(let n=0;n<h;n++)paint(x,baseline-n,c,.30+.32*n/h);
    paint(x,baseline-h,edge,.45);
    if(h>7)paint(x,baseline+4,c,.32);
   }
  }
  if(w.thunder){
   const duration=7.8,cycle=Math.floor(time/duration),t=wrap(time,duration);
   const energy=cap(t/.22)*cap((1.22-t)/.8);
   if(energy>.01)for(const [x,y,u,v,r] of bolts[cycle%bolts.length]){
    const steps=Math.ceil(Math.hypot(u-x,v-y));
    for(let j=0;j<=steps;j++){
     const a=x+(u-x)*j/steps,b=y+(v-y)*j/steps;
     line(a-7,b,15,2,[155,162,255],energy*.12*r);
     line(a-3,b,7,2,ice,energy*.26*r);
     line(a-1,b,r===1?3:2,2,white,energy*.98);
    }
   }
  }
 }
 function front({time,paint,line,dot,horizon}){
  if(fog){
   const c=mix([108,127,162],[220,235,240],day);
   for(let x=0;x<W;x++){
    const level=196+Math.sin((x-time*speed)/73)*23+Math.sin((x-time*speed*1.6)/143)*26;
    for(let y=74;y<325;y++){
     const k=(y-level)/93;
     paint(x,y,c,cap(1-k*k)*.68);
    }
   }
  }
  if(!w.rate)return;
  const drizzle=w.kind==='drizzle',hail=w.kind==='hail',icy=w.kind==='ice';
  for(const [x0,y0,z,phase] of particles){
   const velocity=w.snow?13+22*z:drizzle?58+35*z:93+82*z;
   const y=wrap(y0+time*velocity,388)-17;
   const sway=w.snow?Math.sin(time*(.72+z*.3)+phase)*(7+11*z):0;
   const drift=w.drift*(w.snow?.61:1.04)+Math.sin(phase)*2;
   const x=wrap(x0+time*drift+sway,W);
   if(w.snow){
    const r=z>.87?3:z>.53?2:1,alpha=.46+z*.5;
    dot(x,y,r,white,alpha);
    if(z>.94){line(x-4,y,9,1,white,.78);line(x,y-4,1,9,white,.78)}
   }else if(hail&&z>.43){
    dot(x,y,z>.77?3:2,ice,.92);dot(x-1,y-1,1,white,.97);
   }else{
    const len=Math.round((drizzle?6:9)+(drizzle?4:10)*z);
    const alpha=(drizzle?.36:.40)+.45*z;
    for(let j=0;j<len;j++){
     const dx=x+j*drift/velocity;
     paint(dx,y+j,icy?ice:white,alpha*(.42+.58*j/len));
     if(z>.29)paint(dx+1,y+j,pale,alpha*.67);
    }
    if(icy&&z>.5)dot(x+len*drift/velocity,y+len,1,white,.91);
   }
  }
  if(!w.snow)for(const [x,z,phase] of drops){
   const t=wrap(phase+time*(.75+z*.41),1),y=horizon+10+z*(350-horizon);
   const r=t*(6+z*9);
   if(t<.19)line(x,y-2,2,3,white,.73);
   line(x-r,y,r*2+1,1,pale,.61*(1-t));line(x-r*.56,y+2,r*1.12,1,ice,.38*(1-t));
  }
 }
 return {back,front};
}
module.exports={tint,weatherLayer};
