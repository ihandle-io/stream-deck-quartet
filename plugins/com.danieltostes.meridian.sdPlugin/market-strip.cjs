'use strict';
const {svg,txt,cap,quotes,isForex:fx}=require('./faces.cjs');
const {ranges,span,when}=require('./ranges.cjs');
const font=require('./glyphs.json');
const white='#F4F8FF',muted='#B6CADF',blue='#89CFFF',gold='#FFC080',green='#4FE2B1',red='#FF7C8C',bg='#0A111B';
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',day:'2-digit',month:'short'});
const num=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}):'–';
const signed=(v,d=2)=>Math.abs(v)<0.5*10**(-d)?num(0,d):(v>0?'+':'')+num(v,d);
function short(v){
 for(const [x,suffix] of [[1e12,'T'],[1e9,'B'],[1e6,'M'],[1e3,'K']])if(v>=x)return num(v/x,2)+' '+suffix;
 return num(v,0);
}
const card=(g,c='#101E2E')=>svg('<rect x="3" y="3" width="194" height="94" rx="13" fill="'+c+'"/>'+g,bg,true);
const alt=(index,count)=>Array.from({length:count},(_,i)=>'<circle cx="'+(100+11*(i-(count-1)/2))+'" cy="86" r="3" fill="'+(index===i?gold:'#425972')+'"/>').join('');
const stat=(title,value,c=blue,footer='',dots='')=>card(txt(title,29,21,c,177,100)+txt(value,footer?62:68,footer?29:33,white,176,100)+(footer?txt(footer,85,18,muted,172,100):dots));
function change(d,v){
 const b=d.reference||d.previous||d.open,delta=v-b,unit=fx(d.id)?quotes[d.id].split('/')[1]:d.id==='gold'?'USD/g':d.id==='btc'||d.id==='ant'?'USD':'pts';
 return [d.previous?'vs close':'vs start',signed(delta,fx(d.id)?4:2)+' '+unit,delta>0?green:delta<0?red:muted];
}
function metrics(d,v){
 const items=[];
 if(fx(d.id)){
  const [base,quote]=quotes[d.id].split('/');
  items.push(['1.000 '+base,(quote==='USD'?'US$ ':'R$ ')+num(v*1000),green]);
 }
 if(d.volume?.value>0){
  const {label,value,unit}=d.volume;
  items.push([unit==='USD'?label+' · USD':label+' · '+unit,short(value),blue]);
 }
 items.push(change(d,v));
 if(d.open>0){
  const move=(v/d.open-1)*100;
  items.push(['From open',signed(move)+'%',move>=0?green:red]);
 }
 if(Number.isFinite(d.highTime))items.push(['High · Berlin',when(d.rangeId,d.highTime),green]);
 if(Number.isFinite(d.lowTime))items.push(['Low · Berlin',when(d.rangeId,d.lowTime),red]);
 return items;
}
function selection(id){
 const r=span(id);
 const arrow=(x,dir,enabled)=>'<path d="M'+x+' 16l'+dir*6+' 6l'+(-dir*6)+' 6" fill="none" stroke="'+(enabled?gold:'#425972')+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>';
 const dots=ranges.map(({index:i})=>'<rect x="'+(35+13*i)+'" y="39" width="10" height="4" rx="2" fill="'+(r.index===i?gold:'#354B63')+'"/>').join('');
 return arrow(28,-1,r.index>0)+arrow(172,1,r.index<ranges.length-1)+txt(r.label,31,24,gold,130,100)+dots;
}
function range(d,v,year,scrub){
 const annual=year&&d.yearHigh>d.yearLow;
 const low=annual?d.yearLow:d.low,high=annual?d.yearHigh:d.high;
 const ratio=high>low?cap((v-low)/(high-low),0,1):0.5;
 const x=Math.round(18+164*ratio),c=scrub?gold:blue;
 const n=fx(d.id)?4:['ant','stoxx','gold'].includes(d.id)?2:d.high<10000?1:0;
 const stroke=(x1,x2,color,width)=>'<path d="M'+x1+' 58H'+x2+'" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round"/>';
 const needle='<circle cx="'+x+'" cy="58" r="9" stroke="#101E2E" stroke-width="3" fill="'+c+'"/>';
 return card((annual?txt('52 weeks',34,22,c,174,100):selection(d.rangeId))+stroke(18,182,'#354559',5)+stroke(18,x,c,5)+needle+
  txt(num(low,n),87,19,muted,85,54)+txt(num(high,n),87,19,muted,85,146));
}
// Split a single typographic layout across the center three touch regions.
// All displayed characters are local paths. Never embed a feed's XML or URLs.
const clean=s=>String(s||'').normalize('NFC').replace(/\s+/g,' ').trim().slice(0,240);
const shape=ch=>Object.hasOwn(font,ch)?font[ch]:font['?'];
const em=text=>(Array.from(text).reduce((w,ch)=>w+shape(ch)[0]-38,0)+38)/2048;
function clampText(s,limit){
 if(em(s)<=limit)return s;
 let cut='';
 for(const ch of s){if(em(cut+ch+'…')>limit)break;cut+=ch}
 return cut.replace(/\s+\S{0,6}$/u,'')+'…';
}
function lines(s){
 const w=568,words=clean(s).split(' ');
 if(em(words.join(' '))*24<=w)return [[words.join(' '),68,24]];
 let split=0,best=Infinity;
 for(let i=1;i<words.length;i++){
  const a=em(words.slice(0,i).join(' ')),b=em(words.slice(i).join(' '));
  const score=Math.max(a,b)+(b>a?0.02:0);
  if(score<best){best=score;split=i}
 }
 if(split&&best<=w/19){
  const scale=Math.min(24,w/best);
  return [[words.slice(0,split).join(' '),57,scale],[words.slice(split).join(' '),85,scale]];
 }
 let a='';
 while(words.length&&em(a+' '+words[0])*20<=w)a+=(a?' ':'')+words.shift();
 return [[clampText(a||words.shift(),w/20),57,20],[clampText(words.join(' '),w/20),84,20]];
}
const cached=new WeakMap();
function headline(news,index,saved){
 const item=news[index];
 const previous=cached.get(item),key=[index,news.length,saved].join('/');
 if(previous?.key===key)return previous.frames;
 const pieces=['','',''];
 function write(text,y,size,c,left){
  const scale=size/2048,byTile=['','',''];
  let x=left;
  for(const ch of text){
   const [advance,path]=shape(ch);
   for(let j=0;j<3;j++){
    const local=x-j*200;
    if(path&&local+advance*scale>=-6&&local<=206)byTile[j]+='<path transform="translate('+local.toFixed(2)+' '+y+') scale('+scale+' '+(-scale)+')" d="'+path+'"/>';
   }
   x+=(advance-38)*scale;
  }
  for(let j=0;j<3;j++)if(byTile[j])pieces[j]+='<g fill="'+c+'">'+byTile[j]+'</g>';
 }
 const stampLabel=(saved?'Saved · ':'')+date.format(item.time)+' '+stamp.format(item.time);
 const source=clampText(clean(item.source)||'News',10.2);
 write(source,26,18,green,16);
 write(stampLabel,26,17,muted,307-em(stampLabel)*8.5);
 const step=(index+1)+'/'+news.length;
 const hint=news.length>1?step+' · Tap next':'Hold to open';
 write(hint,26,17,gold,582-em(hint)*17);
 for(const [s,y,size] of lines(item.title))write(s,y,size,white,16);
 const frames=pieces.map((p,j)=>svg('<rect x="'+(3-j*200)+'" y="3" width="594" height="94" rx="13" fill="#12222D"/>'+p,bg,true));
 cached.set(item,{key,frames});
 return frames;
}
function marketStrip(s){
 const {data:d,headlines:stories,cursor}=s;
 let left,middle;
 if(!d){
  left=stat('Market',s.failed?'Offline':'Loading');middle=card(selection(s.rangeId)+txt(s.failed?'No data':'Loading',78,21,muted,172,100));
 }else{
  const v=d.points[cursor<0?d.points.length-1:cap(cursor,0,d.points.length-1)][1];
  const options=metrics(d,v),i=(s.metric||0)%options.length;
  left=stat(...options[i],'',alt(i,options.length));
  middle=range(d,v,s.annual,cursor>=0);
 }
 const news=stories?.length?headline(stories,(s.story||0)%stories.length,s.newsSaved):
  [stat('High · Berlin',d?.highTime?when(d.rangeId,d.highTime):'–',green),
   stat('Low · Berlin',d?.lowTime?when(d.rangeId,d.lowTime):'–',red),
   stat('Headlines',stories?'No news':'Loading',gold)];
 return [left,middle,...news];
}
module.exports={marketStrip};
