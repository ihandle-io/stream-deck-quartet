'use strict';
const fs=require('node:fs'),path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {overlay}=require('./clock-media.cjs');
const {tile,T,W}=require('./clock-png.cjs');
const {tint,weatherLayer}=require('./clock-fx.cjs');
const {sun,solarDay}=require('./clock-solar.cjs');
const cities=[
 {name:'Berlin',id:'berlin',zone:'Europe/Berlin',lat:52.52,lon:13.405},
 {name:'São Paulo',id:'spcity',zone:'America/Sao_Paulo',lat:-23.5505,lon:-46.6333},
 {name:'New York',id:'nyc',zone:'America/New_York',lat:40.7128,lon:-74.006}
];
const H=3*T,N=W*H,R=Math.PI/180;
const rgb=c=>[parseInt(c.slice(0,2),16),parseInt(c.slice(2,4),16),parseInt(c.slice(4,6),16)];
const hex=c=>'#'+c.map(x=>Math.max(0,Math.min(255,Math.round(x))).toString(16).padStart(2,'0')).join('');
const cap=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const smooth=(a,b,x)=>{const u=cap((x-a)/(b-a));return u*u*(3-2*u)};
const colours=[
 ['040D26','091B43','2B3876','BD6998','23355B','051228','FFCE70','7DE4FF'],
 ['291844','583577','E36875','FFC466','C65E68','361C49','FFEC90','FF8C58'],
 ['083D7D','0E77B3','5FC6E6','FFEDCE','3A98B8','12466B','FFF9CE','FFF4DF']
].map(list=>list.map(rgb));
const preset=[
 ['050D28','11224B','344485','C479A2','334680','091531','FFC676','89CBFF'],
 ['070F24','0D2742','26627B','F49974','235F6C','061936','FFCA63','77FFDC'],
 ['060D2A','131B4D','593D83','EA718C','3B3174','0A1030','FFBC72','8CBEFF']
].map(list=>list.map(rgb));
function daylight(i,ms){
 const c=cities[i],pos=sun(ms);
 const altitude=Math.asin(cap(Math.sin(c.lat*R)*Math.sin(pos.lat*R)+Math.cos(c.lat*R)*Math.cos(pos.lat*R)*Math.cos((pos.lon-c.lon)*R),-1,1))/R;
 const {rise,set}=solarDay(c.lat,c.lon,c.zone,ms);
 const up=ms>=rise&&ms<set;
 const dawn=smooth(-10,-.1,altitude),noon=smooth(2,15,altitude);
 const stage=altitude < -8?'Night':altitude < -1.2?(ms<rise?'Dawn':'Dusk'):altitude < 7?(ms<(rise+set)/2?'Sunrise':'Sunset'):'Daylight';
 const tint=preset[i].map((c,k)=>blend(blend(c,colours[1][k],dawn),colours[2][k],noon));
 return {i,rise,set,stage,up,altitude,dawn,noon,tint,top:hex(tint[0]),sky:hex(tint[1]),accent:hex(tint[6])};
}
function seeded(seed){return n=>{seed=seed*16807%2147483647;return n*seed/2147483647}}
const ivory=rgb('FFF6DC'),gold=rgb('FFD577'),red=rgb('FF5655'),dark=rgb('080F20');
class Scene{
 constructor(){this.images=[];this.old=new Set()}
 reset(i,minute,ms,weather){
   this.weather=weather;
   const f=this.light=tint(daylight(i,ms),weather),C=f.tint;
   this.fx=weatherLayer(f,weather);
   const transmission=1-(f.veiling??0);
   const rand=seeded(4971+i*191);
   if(this.i!==i){
     this.layer=gunzipSync(fs.readFileSync(path.join(__dirname,'clock-'+i+'.bin')));
     if(this.layer.length!==N*12)throw Error('Missing clock art');
   }
   this.i=i;this.minute=minute;
   const data=this.layer;
   const sky=this.sky=new Uint8ClampedArray(N*3),mask=this.mask=new Uint8ClampedArray(N*4);
   const p=f.noon>0?f.noon:f.dawn,below=f.noon>0?4*N:0;
   const horizon=this.horizon=i===1?301:288;
   const sunX=[655,783,312][i],X=this.sunX=sunX+Math.cos((ms-f.rise)*Math.PI/(f.set-f.rise))*83;
   const solar=f.altitude>=-5;
   const Y=solar?cap(182-2.8*f.altitude,56,196):69;
   const radius=solar?69-26*f.noon:33;
   this.darkness=1-smooth(-7,1,f.altitude);
   for(let y=0;y<H;y++){
     const water=y>=horizon;
     const c=water?blend(C[4],C[5],smooth(horizon,H,y)):y<115?blend(C[1],C[2],y/115):blend(C[2],C[3],smooth(110,235,y));
     const wave=Math.cos(y*.196)*9+Math.sin(y*.59)*8;
     for(let x=0;x<W;x++){
       const q=y*W+x,j=q*3,k=q*4;
       const dx=x-X,dy=y-Y,d=Math.sqrt(dx*dx+dy*dy);
       const glow=water?.17*Math.exp(-((dx-wave)**2)/9700):cap(1-d/(solar?265:140))**2*(solar?.91:.58);
       const sun=solar?cap(radius+.5-d)*smooth(-5,0,f.altitude):cap(radius+.5-d)*cap(Math.hypot(dx-11,dy+10)-radius+.5);
       const disc=solar?C[6]:ivory;
       for(let ch=0;ch<3;ch++){
         const atmospheric=c[ch]+transmission*glow*(C[7][ch]-c[ch]);
         sky[j+ch]=atmospheric+transmission*sun*(disc[ch]-atmospheric);
         mask[k+ch]=(1-p)*data[below+k+ch]+p*data[below+N*4+k+ch];
       }
       mask[k+3]=data[k+3];
     }
   }
   this.stars=Array.from({length:68},(_,n)=>[rand(W),rand(136),n%8===0?2.3:1.1,rand(6)]);
   this.clouds=Array.from({length:9},(_,n)=>[rand(W+130)-130,15+rand(132),70+rand(132),1+rand(4),rand(3)+1.2]);
   this.flicker=Array.from({length:104},(_,n)=>[rand(W),horizon+4+rand(H-horizon-6),rand(20)+3,rand(6),rand(2)]);
   this.images=[];this.old=new Set();
 }
 frame(i,ms,now,weather,media){
   const minute=Math.floor(ms/60000);
   if(i!==this.i||minute!==this.minute||weather!==this.weather)this.reset(i,minute,ms,weather);
   const a=this.sky.slice(),fg=this.mask,night=this.darkness,C=this.light.tint,
         time=now/1000,used=new Set();
   function paint(x,y,c,v=1){
     x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=W||y>=H||v<=.019)return;
     used.add(Math.floor(x/T)+9*Math.floor(y/T));
     const n=(y*W+x)*3;
     v=Math.min(1,v);
     for(let b=0;b<3;b++)a[n+b]+=(c[b]-a[n+b])*v;
   }
   function line(x,y,w,h,c,v=1){
     for(let n=0;n<h;n++)for(let m=0;m<w;m++)paint(x+m,y+n,c,v);
   }
   function dot(x,y,r,c,v=1){
     for(let yy=-r;yy<=r;yy++)for(let xx=-r;xx<=r;xx++)paint(x+xx,y+yy,c,cap(r+.4-Math.sqrt(xx*xx+yy*yy))*v);
   }
   if(night>.03&&!(this.light.veiling>.75))for(const [x,y,r,p] of this.stars){
     const glow=.64+.33*Math.sin(time*(.7+p*.16)+p);
     dot(x,y,r,ivory,glow*night);
     if(r>2){line(x-4,y,9,1,ivory,night*glow*.6);line(x,y-4,1,9,ivory,night*glow*.6)}
   }
   if(!this.fx)for(const [x,y,w,h,speed] of this.clouds){
     const dx=(x+230+time*speed)%(W+460)-230,v=(.09+.35*(1-night));
     for(let n=0;n<h;n++)line(dx+n*11,y-n,w-27*n,1,ivory,v);
     line(dx+w*.28,y-h-1,w*.15,2,ivory,v*.78);line(dx-18,y+4,w*.35,1,ivory,v*.66);
   }
   this.fx?.back({time,paint,line});
   if(night<.72&&(!weather||(!weather.rate&&weather.kind!=='fog'&&weather.wind<45))){
     for(let n=0;n<4;n++){
       const x=(time*13+401)%(W+225)-100-19*n,y=53+Math.sin(time*.4)*11+(n%2?7:-5)*n;
       for(let k=0;k<8;k++){
         const d=Math.sin(time*2.7+n)*k*.6-1.6*Math.sin(k*.42);
         dot(x+k,y+d,1,dark,.75);dot(x-k,y+d,1,dark,.75);
       }
     }
   }
   for(let k=0,n=0;k<fg.length;k+=4,n+=3){
     if(!fg[k+3])continue;
     const inv=1-fg[k+3]/255;
     a[n]=fg[k]+inv*a[n];a[n+1]=fg[k+1]+inv*a[n+1];a[n+2]=fg[k+2]+inv*a[n+2];
   }
   for(const [x,y,w,p,f] of this.flicker){
     const X=x+Math.sin(time*(.45+f)+p)*8;
     const sunlight=!(this.light.veiling>.48)&&Math.abs(X-this.sunX)<(H-y)*.9+22;
     const opacity=(.55+.45*Math.sin(time*1.9+p))*(sunlight?.88:.26);
     const mark=sunlight?C[6]:f>.9?C[7]:C[2];
     line(X,y,w*(.5+.45*Math.cos(time+p)),f>1.3?2:1,mark,opacity);
   }
   if(i===1){
     // Crossing traffic follows the two curved carriageways of the Ponte Estaiada.
     for(let n=0;n<7;n++){
       const rear=n%2,q=((n*219+time*(rear?21:17))%1240)-25,x=rear?1190-q:q;
       const u=(x+1)/1.52;
       const t=rear?(Math.sqrt(Math.max(0,700*700+400*u))-700)/200:(898-Math.sqrt(Math.max(0,898*898-392*u)))/196;
       const y=(rear?310-118*t+56*t*t:233+82*t+31*t*t)*.9-4;
       line(x,y-2,10,5,dark);line(x+2,y-4,6,2,dark);
       line(x+(rear?8:0),y,3,2,red);line(x+(rear?0:8),y,3,2,ivory);
     }
   }else if(i===0){
     const X=(time*22)%1460-200;
     for(let n=0;n<3;n++){
       const x=X+44*n;
       line(x,267,43,12,dark);line(x+1,268,41,9,gold);line(x+1,270,41,4,dark);
       for(let m=0;m<5;m++)line(x+4+m*7,270,5,3,ivory,.82);
       line(x+3,276,39,2,red);
     }
     dot(X+130,276,2,ivory);dot(X,275,2,red);
   }else{
     const x=W+80-(time*12)%(W+185),y=327+Math.round(1.7*Math.sin(time*1.5));
     line(x+9,y-5,45,6,ivory);line(x+16,y-10,23,5,ivory);line(x+25,y-17,2,9,dark);dot(x+26,y-17,2,red);
     for(let n=0;n<6;n++)line(x+13+n*6,y-4,4,3,dark);
     for(let n=0;n<8;n++)line(x+n,y+n,63-n*2,1,dark);
     for(let n=0;n<3;n++)line(x+35+n*14,y+9+n*3,40+Math.sin(time*2+n)*13,1,ivory,.6-.13*n);
   }
   const mast=[[319,14],[499,36],[883,8]][i];
   if(time%2<.87)dot(...mast,2,red);
   this.fx?.front({time,paint,line,dot,horizon:this.horizon});
   if(media)overlay(a,now,media,used);
   const dirty=this.images.length?new Set([...used,...this.old]):new Set(Array.from({length:27},(_,j)=>j));
   for(const q of dirty)this.images[q]='data:image/png;base64,'+tile(a,q%9,Math.floor(q/9));
   this.old=used;
   return this.images;
 }
}
module.exports={Scene,cities,daylight};
