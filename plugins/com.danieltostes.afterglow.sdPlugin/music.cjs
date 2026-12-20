'use strict';
// Each row is an eight-step phrase. 0 means rest. The two percussion
// voices have two accents, and melodic steps index a city-specific scale.
const cities = [
  {name:'Berlin', zone:'Europe/Berlin', bpm:106, root:45, scale:[0,3,5,7,10], swing:0.035,
   banks:[
    ['20102010','00100020','10015043','50407084'],
    ['20100210','00200201','15001005','06780403'],
    ['20102010','00100021','10305103','80506503'],
    ['20020101','10100020','10004105','50604087']
   ]},
  {name:'São Paulo', zone:'America/Sao_Paulo', bpm:94, root:38, scale:[0,2,4,7,9], swing:0.085,
   banks:[
    ['20012001','10200120','10041004','30570605'],
    ['20102001','00120120','10401034','67050430'],
    ['20012010','10100210','10504013','30657063'],
    ['21002001','00200102','10031004','70805034']
   ]},
  {name:'New York', zone:'America/New_York', bpm:82, root:41, scale:[0,3,5,7,10], swing:0.15,
   banks:[
    ['20010200','00200021','10040503','05700403'],
    ['20011200','00210020','10050104','40708506'],
    ['21001002','00201020','10304051','57040308'],
    ['20100200','00200020','10504003','40700653']
   ]}
];
const wrap = (n,length) => ((n%length)+length)%length;
const clamp = (n,low,high) => Math.min(high,Math.max(low,n));
const random = length => Math.floor(Math.random()*length);
function initial() {
  return {
    scene:0, level:0.35, muted:false, space:0.36, dry:false, glow:0.66, best:0,
    cities:cities.map(city => ({bpm:city.bpm, bank:0, banks:city.banks.map(b=>b.join(''))}))
  };
}
function restore(raw) {
  const clean=initial();
  if(!raw) return clean;
  for(const name of ['level','space','glow']) {
    if(Number.isFinite(raw[name])) clean[name]=clamp(raw[name],0,1);
  }
  for(const name of ['muted','dry']) clean[name]=raw[name]===true;
  if(Number.isInteger(raw.scene)) clean.scene=wrap(raw.scene,3);
  if(Number.isInteger(raw.best)) clean.best=clamp(raw.best,0,99);
  clean.cities.forEach((city,i)=>{
    const stored=raw.cities?.[i];
    if(!stored) return;
    if(Number.isInteger(stored.bpm)) city.bpm=clamp(stored.bpm,60,158);
    if(Number.isInteger(stored.bank)) city.bank=wrap(stored.bank,4);
    city.banks.forEach((_,b)=>{
      const pattern=stored.banks?.[b];
      if(typeof pattern==='string' && /^[0-2]{16}[0-6]{8}[0-8]{8}$/.test(pattern)) city.banks[b]=pattern;
    });
  });
  return clean;
}
function degree(scene,index) {
  const city=cities[scene];
  return city.root+12*Math.floor(index/5)+city.scale[wrap(index,5)];
}
function keyNote(scene,slot) {
  const row=Math.floor(slot/8),col=slot%8;
  return degree(scene,3+(3-row)*3+col);
}
function pitch(scene,row,step) {
  if(row<2) return row===0 ? 36 : 38;
  return degree(scene, (row===2 ? 0 : 5)+step-1);
}
function noteName(note) {
  return ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'][note%12]+(Math.floor(note/12)-1);
}
function voices(scene,pattern,step) {
  const result=[];
  for(let row=0;row<4;row++) {
    const value=Number(pattern[row*8+step]);
    if(!value) continue;
    const velocity=row<2 ? (value===2 ? 0.94 : 0.58) : row===2 ? 0.76 : (step%2 ? 0.54 : 0.65);
    result.push([row,pitch(scene,row,value),velocity]);
  }
  return result;
}
function edit(scene,city,slot,held) {
  const source=city.banks[city.bank];
  const row=Math.floor(slot/8);
  const old=Number(source[slot]);
  let value=Number(cities[scene].banks[city.bank][row][slot%8]) || [1,1,1,5][row];
  if(held && old) value=1+old%[2,2,6,8][row];
  else if(old) value=0;
  city.banks[city.bank]=source.slice(0,slot)+value+source.slice(slot+1);
  return value;
}
function remix(scene,city,reset) {
  const base=cities[scene].banks[city.bank].join('');
  if(reset){city.banks[city.bank]=base;return}
  const cells=Array.from(base);
  // Preserve the downbeat and backbeat. Change syncopation and notes together.
  for(const slot of [1,3,5,7,9,11,12,13,15]) if(Math.random()<0.27) cells[slot]=cells[slot]==='0'?'1':'0';
  for(let i=17;i<32;i++) {
    if(cells[i]!=='0') {
      if(Math.random()<0.16) cells[i]='0';
      else if(Math.random()<0.65) cells[i]=String(1+random(i<24 ? 5 : 8));
    }else if(Math.random()<0.25) cells[i]=String(1+random(i<24 ? 4 : 7));
  }
  cells[16]='1';
  cells[26]=String(3+random(5));
  city.banks[city.bank]=cells.join('');
}
module.exports={cities,restore,degree,keyNote,pitch,noteName,voices,edit,remix,wrap,clamp,random};
