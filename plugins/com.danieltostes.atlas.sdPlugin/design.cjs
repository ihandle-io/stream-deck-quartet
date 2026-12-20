'use strict';
const {paper,ink,box,circle,svg,text}=require('./type.cjs');
const mint='#58FFF0',gold='#FFCA69',red='#FF8F80',blue='#89C7FF',ice='#BDD2E2';
const shapes={
 earth:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 3C6.5 6 6.5 18 12 21C17.5 18 17.5 6 12 3M3 12H21M5 6.5Q12 10 19 6.5M5 17.5Q12 14 19 17.5',
 route:'M3 12L4 10L11 10L18 3Q22 1 21 5L15 12L15 20L13 22L10 15L6 18L6 21L5 22L2 19L1 16L2 15L5 15L8 13Z',
 iss:'M7 10L12 5L19 12L14 17ZM4 7L1 4L4 1L10 7L7 10ZM17 14L23 20L20 23L14 17ZM16 9L20 5M19 3L22 6M4 13Q1 18 6 20Q9 21 11 19ZM6 18L3 21',
 atlas:'M5 17A9 9 0 1 1 19 17M3.3 14.5Q12 11 20.7 14.5M4 8Q12 4 20 8M12 3Q4 10 12 21Q20 10 12 3M2 21L10 18M14 18L22 21',
 city:'M5 10A7 7 0 1 1 19 10Q19 15 12 22Q5 15 5 10ZM15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10Z',
 sun:'M2 17H22M5 21H19M6 17A6 6 0 0 1 18 17M12 3V7M3 7L5 10M21 7L19 10',
 zoom:'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10ZM15 15L22 22M6 10H14M10 6V14',
 dist:'M4 20L20 4M3 14V21H10M14 3H21V10',
 clock:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 6V12L17 15',
 date:'M3 6Q3 4 5 4H19Q21 4 21 6V19Q21 21 19 21H5Q3 21 3 19ZM3 10H21M8 2V6M16 2V6M7 15H11',
 lapse:'M2 5L11 12L2 19ZM13 5L22 12L13 19Z',
 pause:'M7 5V19M17 5V19'
};
function icon(kind,x,y,size,c=paper,width=1.65) {
 return '<path transform="translate('+x+' '+y+') scale('+size/24+')" d="'+shapes[kind]+'" stroke="'+c+'" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="'+width+'"/>';
}
function action(id,mode) {
 const [color,label,bg]=({earth:[mint,'Earth','#083D44'],route:[gold,'Flight','#432F1C'],iss:[red,'Orbit','#442331'],atlas:[mint,'Atlas','#093340']})[id];
 const on=id===mode;
 let b='<defs><radialGradient id="top" cx=".5" cy=".29" r=".75"><stop stop-color="'+bg+'"/><stop offset="1" stop-color="'+ink+'"/></radialGradient></defs>';
 b+=box(0,0,100,100,0,'url(#top)')+icon(id,24,11,52,color,1.42)+text(label,84,24,paper,89);
 if(on)b+=box(25,92,50,3,1.5,color);
 return svg(b);
}
const fmt=new Map();
function local(ms,zone='UTC',date=false){
 const key=zone+'/'+date;
 if(!fmt.has(key))fmt.set(key,new Intl.DateTimeFormat('en-GB',{timeZone:zone,...(date?{day:'2-digit',month:'short'}:{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}));
 return fmt.get(key).format(ms);
}
function duration(mins){
 const total=Math.round(Math.abs(mins));
 return (total>=60?Math.floor(total/60)+'h ':'')+String(total%60).padStart(2,'0')+'m';
}
function panel(i,s) {
 const {time,mode,city,to,solar,zoom,pass,pos,km,playing,rate,field}=s;
 const title=city.name.toUpperCase(),clock=local(time,city.zone);
 const orbit=mode==='iss',fly=mode==='route';
 const now=s.live;
 const date=new Date(time);
 const solarField=['Sunrise','Sunset','Daylight'][field];
 let light=solar?field===2?duration(solar.hours*60):[solar.rise,solar.set][field]!=null?local([solar.rise,solar.set][field],city.zone):solar.hours>=23.98?'Polar day':solar.hours<.02?'Polar night':'—':'—';
 const jump=pass?local(pass.peak,city.zone):pos?'None':s.loading?'Loading':s.offline?'Offline':'Out of range';
 const z=zoom+'×';
 const dateShift=local(time,to.zone,true)!==local(time,city.zone,true);
 const panels=[
  ['city',mint,title,clock,local(time,city.zone,true)+'  ·  City'],
  fly?['route',gold,to.name.toUpperCase(),local(time,to.zone),dateShift?local(time,to.zone,true)+'  ·  Swap':'Turn  ·  Swap']:
  orbit?['iss',red,pass?'PEAK  '+local(pass.peak,city.zone,true).toUpperCase():'PASS PEAK',jump,pass?Math.round(pass.elevation)+'°  ·  Jump':pos?'Next 24 h':s.offline?'ISS data':'Push for now']:
       ['sun',gold,solarField.toUpperCase(),light,'Local  ·  Turn'],
  fly?['dist',gold,'DISTANCE',Math.round(km).toLocaleString('en-GB')+' km','Zoom  '+z]:
  orbit?['zoom',red,'ISS  ·  '+z,pos?Math.round(pos.alt)+' km':'—',pos?pos.speed.toFixed(2)+' km/s':'No estimate']:
       ['zoom',mint,'ZOOM',z,zoom===1?'View city':'Fit world'],
  ['clock',now?mint:gold,'TIME  UTC',local(time),now?'Live  ·  Turn':playing?'In motion':'Push for now'],
  ['date',blue,'DATE  UTC',local(time,'UTC',true),date.getUTCFullYear()+(orbit?'  ·  Hour':'  ·  Day')],
  [playing?'pause':'lapse',playing?mint:blue,'TIME LAPSE',rate>=60?rate/60+' h/s':rate+' min/s',playing?'Pause':'Press play']
 ];
 return panels[i];
}
function dial(i,s){
 const [iconId,c,title,value,sub]=panel(i,s);
 let b=box(0,0,200,100,0,ink)+box(0,10,1,80,.5,'#2E4759');
 b+=icon(iconId,11,7,23,c,1.9)+text(title,25,18.5,c,144,111);
 b+=text(value,65,41,paper,180,100)+text(sub,90,17.5,ice,175,100);
 return svg(b,ink,200);
}
module.exports={icon,text,action,dial,panel,svg,local};
