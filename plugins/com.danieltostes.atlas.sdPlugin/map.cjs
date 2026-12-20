'use strict';
const fs=require('node:fs'),path=require('node:path');
const {gunzipSync,deflateSync,crc32}=require('node:zlib');
const geo=require('./geo.cjs');
const T=108,W=8*T,H=4*T,SW=2160,SH=1080,D=Math.PI/180;
function raster(file){
  const buf=gunzipSync(fs.readFileSync(path.join(__dirname,file+'.rgb.gz')));
  if(buf.length!==SW*SH*3)throw Error('Incorrect raster size');
  return buf;
}
const day=raster('day'),night=raster('night');
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const wrap=x=>x-360*Math.floor((x+180)/360);
const cyan=[45,252,238],cream=[255,251,224],gold=[255,176,44],pink=[255,87,98],dark=[2,10,26];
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
function projection(focus,zoom=1){
  const k=W*zoom/360;
  const lon=zoom===1?4:focus.lon-.34*T/k;
  const lim=90-90/zoom;
  const lat=zoom===1?0:clamp(focus.lat-.34*T/k,-lim,lim);
  return {k,lat,lon,at:(x,y)=>({lon:wrap(lon+(x-W/2)/k),lat:lat-(y-H/2)/k}),
   xy:p=>[W/2+wrap(p.lon-lon)*k,H/2-(p.lat-lat)*k]};
}
function pick(slot,proj) {
  const point=proj.at(((slot%8)+.5)*T,((slot>>3)+.5)*T);
  let nearest=Infinity,index=0;
  geo.cities.forEach((c,i)=>{
    const score=Math.hypot(wrap(point.lon-c.lon)*Math.max(.42,Math.cos(point.lat*D)),point.lat-c.lat);
    if(score<nearest){nearest=score;index=i}
  });
  return index;
}
function land(proj,t) {
  const sun=geo.sun(t),sn=Math.sin(sun.lat*D),cs=Math.cos(sun.lat*D);
  const a=new Uint8ClampedArray(W*H*3);
  const indices=new Int32Array(W),light=new Float32Array(W),grid=new Float32Array(W);
  const stride=proj.k<5?30:proj.k<10?15:5;
  for(let x=0;x<W;x++){
    const lon=proj.at(x+.5,H/2).lon;
    indices[x]=3*clamp(Math.floor((180+lon)*SW/360),0,SW-1);
    light[x]=cs*Math.cos((lon-sun.lon)*D);
    grid[x]=Math.max(0,1-Math.abs(lon-Math.round(lon/stride)*stride)*proj.k);
  }
  const span=proj.k<3?1:0;
  let j=0;
  for(let y=0;y<H;y++){
    const lat=proj.at(0,y+.5).lat;
    const y0=clamp(Math.floor((90-lat)*SH/180),0,SH-1)*SW*3;
    const y1=y0+(y0<3*SW*(SH-1)?SW*3*span:0);
    const sin=Math.sin(lat*D)*sn,cos=Math.cos(lat*D);
    const gridY=Math.max(0,1-Math.abs(lat-Math.round(lat/stride)*stride)*proj.k);
    for(let x=0;x<W;x++){
      const i=y0+indices[x],ii=y1+indices[x],dx=indices[x]<3*(SW-1)?3*span:0;
      const d=cos*light[x]+sin;
      const m=clamp((d+.13)*4.8,0,1),blend=m*m*(3-2*m);
      const luminance=blend*(.87+.28*Math.sqrt(Math.max(0,d)));
      const twilight=Math.max(0,1-Math.abs(d+.019)*8);
      const edge=Math.max(0,1-Math.abs(d)*115);
      const g=13*Math.max(gridY,grid[x])+(Math.abs(lat)*proj.k<.9&&x%9<4?18:0);
      const r=(day[i]+day[i+dx]+day[ii]+day[ii+dx])*.25;
      const v=(day[i+1]+day[i+dx+1]+day[ii+1]+day[ii+dx+1])*.25;
      const b=(day[i+2]+day[i+dx+2]+day[ii+2]+day[ii+dx+2])*.25;
      const sea=clamp((b-r-5)/24,0,1);
      const ice=clamp((Math.min(r,v,b)-135)/100,0,1);
      const bright=luminance*(1-.33*ice);
      const l=Math.max(night[i],night[i+dx],night[ii],night[ii+dx]);
      const lamp=Math.max(0,l-16)*(1-blend);
      const shade=1-blend,base=shade*(r*.076+v*.081+12*(1-sea));
      a[j++]=bright*(r*1.05+3)+shade*3+base*.47+lamp*1.65+twilight*64+edge*109+g*.8;
      a[j++]=bright*(v*1.13+10+sea*24)+shade*14+base*1.08+lamp*1.01+twilight*34+edge*65+g;
      a[j++]=bright*(b*1.02+11+sea*37+ice*57)+shade*38+base*1.13+lamp*.32+twilight*22+edge*14+g*1.2;
    }
  }
  return {a,sun};
}
function atlas(s) {
  const {proj,time,mode,city,to,pos,track}=s;
  const {a,sun}=land(proj,time);
  function paint(x,y,c,op){
    if(x<0||x>=W||y<0||y>=H||op<=0)return;
    const i=3*(y*W+x);
    op=Math.min(1,op);
    for(let k=0;k<3;k++)a[i+k]+=(c[k]-a[i+k])*op;
  }
  function disk(x,y,r,c,alpha=1,inner=0){
    for(let j=Math.floor(y-r);j<=y+r+1;j++)for(let i=Math.floor(x-r);i<=x+r+1;i++){
      const d=Math.sqrt((i-x)**2+(j-y)**2);
      paint(i,j,c,alpha*clamp(r+.5-d,0,1)*(inner?clamp(.5+d-inner,0,1):1));
    }
  }
  function stroke(x,y,u,v,r,c,op=1){
    const steps=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)));
    for(let i=0;i<=steps;i++)disk(x+(u-x)*i/steps,y+(v-y)*i/steps,r,c,op);
  }
  function pathLine(points,color){
    for(const [w,col,opacity] of [[2.55,dark,.32],[1.22,color,.94]]){
      for(let i=1;i<points.length;i++){
        const [x,y]=proj.xy(points[i-1]),[u,v]=proj.xy(points[i]);
        const period=proj.k*360;
        const dx=u-x;
        if(Math.abs(dx)>period*.5){
          const shift=Math.sign(dx)*period;
          stroke(x,y,u-shift,v,w,col,opacity);
          stroke(x+shift,y,u,v,w,col,opacity);
        }else stroke(x,y,u,v,w,col,opacity);
      }
    }
    for(let i=10;i<points.length-1;i+=10)disk(...proj.xy(points[i]),2.15,cream);
  }
  function pin(p,color){
    const [x,y]=proj.xy(p);
    disk(x,y,15,dark,.31);
    disk(x,y,12,dark,.91,8.5);
    disk(x,y,11.1,color,1,9.3);
    disk(x,y,6,dark);
    disk(x,y,4.1,color);disk(x,y,2,cream);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])stroke(x+dx*12,y+dy*12,x+dx*16,y+dy*16,.85,color);
  }
  if(mode==='earth'){
    const [x,y]=proj.xy(sun);
    disk(x,y,14,dark,.24);
    for(let n=0;n<8;n++){
      const u=Math.cos(n*Math.PI/4),v=Math.sin(n*Math.PI/4);
      stroke(x+u*8,y+v*8,x+u*11,y+v*11,1.05,cream);
    }
    disk(x,y,6,gold);disk(x,y,4.7,cream);
  }
  if(mode==='route'){
    const arc=geo.route(city,to);
    pathLine(arc,gold);
    pin(to,gold);
  }
  if(mode==='iss'&&pos){
    pathLine(track,pink);
    const [x,y]=proj.xy(pos);
    disk(x,y,15,dark,.77);disk(x,y,14,pink,1,12.7);
    stroke(x-7,y+4,x+7,y-4,1,cream);
    for(const i of [-1,1])stroke(x+6*i-1.6,y-3*i-2.9,x+6*i+1.6,y-3*i+2.9,2.1,cream);
    disk(x,y,3.8,pink);disk(x,y,2.3,cream);
  }
  pin(city,cyan);
  return Array.from({length:32},(_,i)=>tile(a,i%8,i>>3));
}
module.exports={atlas,projection,pick,T,W,H};
