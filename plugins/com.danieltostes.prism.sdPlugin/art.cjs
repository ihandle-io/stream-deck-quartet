'use strict';
const palettes=require('./palettes.cjs');
const series=['Dune','Tide','Bloom','Forma'];
const stamps=['Spark','Sun','Petal','Orbit','Bolt','Daisy','Heart','Cross','Eye','Flare'];
const formats=[['Wide',4320,2160],['4K',3840,2160],['Square',2160,2160],['Poster',2400,3000],['Phone',1440,3200]];
const wrap=(n,len)=>((n%len)+len)%len;
const range=(n,lo,hi,d)=>Number.isInteger(n)&&n>=lo&&n<=hi?n:d;
function random(seed){
 let x=seed|0;
 return ()=>{
   let t=x=(x+0x6d2b79f5)|0;
   t=Math.imul(t^(t>>>15),t|1);
   t^=t+Math.imul(t^(t>>>7),t|61);
   return ((t^(t>>>14))>>>0)/4294967296;
 }
}
function colors(item) {
 const p=palettes[item.ink].slice(1);
 if(item.invert)[p[0],p[1]]=[p[1],p[0]];
 return p;
}
function stamp(kind,c,accent){
 const circle=(r,color)=>'<circle r="'+r+'" fill="'+color+'"/>';
 const radial=(n,obj)=>Array.from({length:n},(_,i)=>'<g transform="rotate('+(i*360/n).toFixed(2)+')">'+obj+'</g>').join('');
 const path=d=>'<path d="'+d+'" fill="'+c+'"/>';
 const centered=(n,r)=>radial(n,'<ellipse cy="-19" ry="17" rx="'+r+'" fill="'+c+'"/>');
 switch(kind){
  case 0:return path('M0-40 Q3-4 38 0 Q4 3 0 40 Q-3 4-38 0 Q-4-3 0-40Z');
  case 1:return radial(16,'<path d="M-3-18L0-39L3-18Z" fill="'+c+'"/>')+circle(18,c);
  case 2:return centered(5,13)+circle(9,accent);
  case 3:return circle(28,c)+circle(15,accent)+'<ellipse rx="39" ry="11" stroke="'+c+'" stroke-width="4" fill="none" transform="rotate(-30)"/>';
  case 4:return path('M3-36H29L6-6H26L-21 38L-8 9H-28Z');
  case 5:return centered(12,5)+circle(12,accent);
  case 6:return path('M0 33C-18 17-44 1-32-21Q-15-39 0-16Q15-39 32-21C44 1 18 17 0 33Z');
  case 7:return path('M-11-32H11V-11H32V11H11V32H-11V11H-32V-11H-11Z');
  case 8:return path('M-39 0Q0-43 39 0Q0 43-39 0Z')+circle(17,accent)+circle(8,c)+
    '<circle cx="4" cy="-4" r="3" fill="'+accent+'"/>';
  default:return radial(8,'<path d="M-6 0L-5-36H5L6 0Z" fill="'+c+'"/>')+circle(9,accent);
 }
}
function sticker(kind,color,p,x,y,scale){
 const accent=p[color===1?0:1];
 const mark=stamp(kind,p[color],accent);
 return '<g transform="translate('+x+' '+y+') scale('+scale+')">'+
 '<g transform="translate(1.7 2.5) scale(1.045)">'+stamp(kind,accent,accent)+'</g>'+mark+'</g>';
}
function makeArt(item,aspect=2){
 const p=colors(item);
 const build=require('./'+series[item.style].toLowerCase()+'.cjs');
 const background=build({rnd:random(item.seed),p,detail:item.detail,phase:item.phase,edge:Math.max(0,400-200*aspect)});
 let body='<g id="print">'+background+'</g><g id="stamps">';
 for(let q=0;q<32;q++){
   const k=item.marks[q];if(k==null)continue;
   body+=sticker(Math.floor(k/6),k%6,p,50+100*(q%8),50+100*(q>>3),1);
 }
 return body+'</g>';
}
function svg(body,w=800,h=400) {
 const aspect=w/h, width=400*aspect,x=(800-width)/2;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+x+' 0 '+width+' 400" overflow="hidden">'+body+'</svg>';
}
function fresh(slot){
 const style=slot>>3,col=slot%8;
 const table=[[0,8,2,6,5,4,11,7],[6,9,0,4,3,7,10,1],[1,7,3,8,2,11,4,0],[0,6,5,3,7,2,9,8]];
 return {style,seed:(43189+slot*7331)>>>0,ink:table[style][col],invert:false,
 detail:([5,4,6,3,5,6,4,5])[col],phase:style===3?0:(slot*5)%16,marks:Array(32).fill(null),pin:false};
}
function clean(o,i){
 const d=fresh(i);
 if(!o||typeof o!=='object')return d;
 for(const [k,lo,hi] of [['seed',0,4294967295],['ink',0,palettes.length-1],['style',0,3],['detail',1,8],['phase',0,15]]){
   d[k]=range(o[k],lo,hi,d[k]);
 }
 d.pin=o.pin===true;d.invert=o.invert===true;
 if(Array.isArray(o.marks))d.marks=d.marks.map((_,i)=>range(o.marks[i],0,6*stamps.length-1,null));
 return d;
}
class Studio {
 constructor(saved={}){
   this.sheet=Array.from({length:32},(_,i)=>clean(saved?.sheet?.[i],i));
   this.slot=range(saved?.slot,0,31,0);
   this.format=range(saved?.format,0,formats.length-1,0);
   this.stamp=range(saved?.stamp,0,stamps.length-1,0);
   this.color=range(saved?.color,0,5,0);
   this.grid=true;this.playing=false;this.proof=false;this.undo=[];this.redo=[];
 }
 get item(){return this.sheet[this.slot]}
 data(){return {sheet:this.sheet,slot:this.slot,format:this.format,stamp:this.stamp,color:this.color}}
 snapshot(){return JSON.stringify({sheet:this.sheet,slot:this.slot,grid:this.grid})}
 checkpoint(){
   this.undo.push(this.snapshot());if(this.undo.length>60)this.undo.shift();
   this.redo.length=0;
 }
 history(forward){
   this.playing=false;
   const [from,to]=forward?[this.redo,this.undo]:[this.undo,this.redo];
   if(!from.length)return 'No more';
   to.push(this.snapshot());Object.assign(this,JSON.parse(from.pop()));
   return forward?'Redone':'Undone';
 }
 key(kind,n,held=false){
   this.playing=false;
   if(kind==='tile'){
     if(this.grid){
       if(held){this.checkpoint();const t=this.sheet[n];t.pin=!t.pin;return t.pin?'Pinned':'Unpinned'}
       this.slot=n;this.grid=false;
     }else{
       const mark=this.stamp*6+this.color;
       this.checkpoint();
       this.item.marks[n]=held||this.item.marks[n]===mark?null:mark;
     }
   }else if(kind==='sheet')this.grid=!this.grid;
   else if(kind==='mix'){
     if(held)return this.history(false);
     if(this.grid&&this.sheet.every(x=>x.pin))return 'All pinned';
     this.checkpoint();
     this.sheet.forEach((v,i)=>{
       if(this.grid?v.pin:i!==this.slot)return;
       const next=fresh(i);
       next.seed=(v.seed+1+Math.floor(Math.random()*4294967294))>>>0;
       next.ink=wrap(v.ink+1+Math.floor(Math.random()*(palettes.length-1)),palettes.length);
       next.phase=Math.floor(Math.random()*16);
       if(this.grid)this.sheet[i]=next;
       else Object.assign(v,{seed:next.seed,ink:next.ink,phase:next.phase});
     });
     return 'Remixed';
   }
 }
 knob(n,ticks=0,held=false){
   if(n===5){
     if(!ticks)return this.history(held);
     this.format=wrap(this.format+ticks,formats.length);
     return;
   }
   if(n===0&&!ticks){this.proof=!this.proof;this.grid=false;return}
   this.grid=false;
   const a=this.item;
   if(n===4){
     if(ticks)this.stamp=wrap(this.stamp+ticks,stamps.length);
     else if(held){
       this.checkpoint();a.marks.fill(null);return 'Cleared';
     }else this.color=wrap(this.color+1,6);
     return;
   }
   if(n===3&&!ticks){
     if(!this.playing)this.checkpoint();
     this.playing=!this.playing;return;
   }
   this.playing=false;this.checkpoint();
   if(n===0)a.style=wrap(a.style+ticks,4);
   if(n===1){if(ticks)a.ink=wrap(a.ink+ticks,palettes.length);else a.invert=!a.invert}
   if(n===2)a.detail=ticks?Math.max(1,Math.min(8,a.detail+ticks)):5;
   if(n===3)a.phase=wrap(a.phase+ticks,16);
 }
 advance(){if(this.playing)this.item.phase=wrap(this.item.phase+1,16)}
}
module.exports={Studio,series,palettes,formats,stamps,makeArt,svg,sticker,stamp,colors,wrap,fresh};
