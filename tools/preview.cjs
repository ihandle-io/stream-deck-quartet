'use strict';
// Re-render the actual Windows profile using synthetic data, offline.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {Resvg}=require('@resvg/resvg-js');
const target=process.argv[2]||path.resolve(__dirname,'../dist/Windows/Quartet.streamDeckProfile');
const out=process.argv[3]||path.resolve(__dirname,'../dist/Windows/Example.png');
const program=String.raw`import base64, json, zipfile, sys
z=zipfile.ZipFile(sys.argv[1])
p=next(x for x in z.namelist() if x.endswith('.sdProfile/manifest.json'))
src=p[:-13]+'Profiles/'+json.loads(z.read(p))['Pages']['Current'].upper()+'/'
layout=json.loads(z.read(src+'manifest.json'))
for c in layout['Controllers']:
 for a in c['Actions'].values():
  img=a['States'][0].get('Image')
  if img:a['png']=base64.b64encode(z.read(src+img)).decode('ascii')
print(json.dumps(layout))`;
const layout=JSON.parse(execFileSync(process.env.PYTHON|| (process.platform==='win32'?'python':'python3'),['-c',program,target],{encoding:'utf8'}));
// Ensure a public screenshot never inherits a user's home forecast.
process.env.APPDATA='invalid';
Object.defineProperty(process,'platform',{value:'win32'});
const {face,quotes,audio}=require('../plugins/com.danieltostes.meridian.sdPlugin/faces.cjs');
const now=Date.parse('2026-12-18T18:35:00Z');
const state={base:1,forecast:0,shift:0,mode:'timer',minutes:25,alt:new Set(),old:new Set(),history:{},audio:{},markets:{},
 stats:{cpu:28,ram:43,ramTotalGB:64,gpu:67,cpuTemp:59,gpuTemp:68,fps:142,down:86.4,up:9.1},
 days:[{temp:6,rain:45,lo:3,hi:8,code:61,uv:0.6,aqi:27}]};
for(const [id,n] of Object.entries(state.stats))state.history[id]=Array.from({length:42},(_,i)=>n*(1+.14*Math.sin(i*i*1.23+n)+.22*Math.cos(n+i*.49)));
audio.forEach((key,i)=>state.audio[key]={available:true,level:[72,41,58,33,81][i],muted:false});
Object.keys(quotes).forEach((key,i)=>state.markets[key]={price:[6.05,5.66,1.0689,45892,161683,49623,608.2,118.2,125.45][i],time:now,change:[-.58,-.09,.38,-.57,.96,1.32,.68,-1.56,2.4][i]});
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1476" height="858" viewBox="0 0 1230 715"><rect width="1230" height="715" fill="#22252B" rx="25"/>';
let n=0;
for(const c of layout.Controllers){
 for(const [pos,item] of Object.entries(c.Actions)){
  const [col,row]=pos.split(',').map(Number),button=c.Type==='Keypad';
  const x=button?26+132*col:26+196.3*col, y=button?26+132*row:563, w=button?122:196.3, h=button?122:99;
  const uri=item.png?'image/png;base64,'+item.png:'image/svg+xml;base64,'+Buffer.from(face(item.UUID.split('.').pop(),state,now)).toString('base64');
  svg+='<clipPath id="crop'+n+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(button?13:1)+'"/></clipPath><image clip-path="url(#crop'+n+')" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" href="data:'+uri+'"/>';
  if(!button)svg+='<rect x="'+(x+64)+'" y="684" width="68" height="5" rx="2.5" fill="#667486"/>';
  n++;
 }
}
const bytes=new Resvg(svg+'</svg>',{font:{loadSystemFonts:false}}).render().asPng();
fs.writeFileSync(out,bytes);
