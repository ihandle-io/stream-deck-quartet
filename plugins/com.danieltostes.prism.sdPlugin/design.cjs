'use strict';
const {box,circle,svg,text}=require('./type.cjs'),art=require('./art.cjs');
const paper='#FFF2D8',ink='#1B1623',hot='#FC563E',sun='#FFC648',blue='#244BE7',pink='#FF9EB6',teal='#62DCBC';
const swatches=[hot,blue,sun,pink,teal,ink];
const shapes={
 edit:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15M8 16L9 12L15 6L18 9L12 15ZM14 7L17 10',
 grid:'M2 2H10V10H2ZM14 2H22V10H14ZM2 14H10V22H2ZM14 14H22V22H14Z',
 mix:'M2 6H5C10 6 13 18 18 18H22M18 14L22 18L18 22M2 18H5Q7 18 9 15M14 9Q16 6 18 6H22M18 2L22 6L18 10',
 save:'M12 2V15M6 9L12 15L18 9M3 15V21H21V15',
 done:'M3 11L9 17L21 5',
 error:'M12 6V13M12 17V18M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12',
 proof:'M2 4H22V17H2ZM12 17V21M7 21H17',
 detail:'M2 6H22M2 12H22M2 18H22M7 3V9M15 9V15M9 15V21',
 phase:'M3 13Q7-6 12 12Q17 30 21 11',
 play:'M6 3L20 12L6 21Z',
 pause:'M7 4V20M17 4V20',
 size:'M2 5H22V19H2ZM5 8H8M5 8V11M19 16H16M19 16V13'
};
function icon(kind,x,y,size,c=ink,width=2){
 return '<path transform="translate('+x+' '+y+') scale('+size/24+')" d="'+shapes[kind]+'" stroke="'+c+'" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="'+width+'"/>';
}
function logo(scale=1,y=0){
 return '<g transform="translate(50 '+(50+y)+') scale('+scale+')">'+
  ['#FF5039','#FF994C','#FFCD42','#80DEB2','#3B76FA','#CA9AFF'].map((c,i)=>'<g transform="rotate('+(i*60)+')"><path d="M-1 0L-16-26Q-1-42 17-28L17-10Z" fill="'+c+'"/></g>').join('')+
  '<path d="M-11 0L-5.5-9.5H5.5L11 0L5.5 9.5H-5.5Z" fill="'+ink+'"/></g>';
}
function action(id,s={grid:true}){
 if(id==='prism')return svg(logo(.78,-14)+text('Prism',86,25,paper,85),ink);
 const buttons={
  sheet:s.grid?['edit','Edit',ink,paper]:['grid','Grid',ink,paper],
  mix:['mix','Remix',ink,sun],
  save:['save','Save',paper,blue],
  busy:['phase','Saving',ink,pink],
  done:['done','Saved',ink,teal],
  error:['error','Retry',paper,'#B62838']
 };
 const [kind,label,c,bg]=buttons[id==='save'&&s.saving?s.saving:id];
 let b=icon(kind,26,12,48,c,2.1)+text(label,86,24,c,88);
 if(id==='sheet')b+=box(35,5,30,3,1.5,hot);
 return svg(b,bg);
}
function dial(i,s){
 const v=s.item,p=art.colors(v),format=art.formats[s.format],count=String(s.slot+1).padStart(2,'0');
 let [title,value,foot,iconId]=[
   ['STYLE  '+count,art.series[v.style],s.proof?'Close view':(process.platform==='win32'?'PC view':'Mac view'),'proof'],
   ['INKS',art.palettes[v.ink][0],v.invert?'Reversed':'Flip inks','inks'],
   ['DETAIL',v.detail+' / 8','Reset','detail'],
   ['PHASE',String(v.phase+1).padStart(2,'0')+' / 16',s.playing?'Pause':'Animate',s.playing?'pause':'play'],
   ['STAMP',art.stamps[s.stamp],'Ink  '+(s.color+1)+'/6','stamp'],
   ['FORMAT',format[0],format[1]+' × '+format[2],'size']
 ][i];
 if(i===5&&s.flash){value=s.flash;title='STUDIO';foot=s.flashSub||'Prism'}
 const bar=swatches[i];
 let b=box(0,0,200,100,0,paper)+box(0,0,200,5,0,bar)+box(0,12,1.3,79,.65,'#D6C9B6');
 if(i===1){
   for(let q=0;q<6;q++)b+=box(25+q*25,77,25.1,14,0,p[q]);
   b+=text(title,28,17,ink,117,108)+circle(50,22,9,ink)+circle(54,22,6,paper);
 }else{
   if(i===4){
     b+=box(17,9,34,27,6,p[s.color===1?0:1])+art.sticker(s.stamp,s.color,p,34,22,.29);
   }else b+=icon(iconId,27,10,23,ink,2.3);
   b+=text(title,28,17,ink,125,114)+text(foot,90,17.4,'#544B4A',176,100);
 }
 b+=text(value,65,37,ink,176,100);
 return svg(b,paper,200);
}
module.exports={icon,text,action,dial,svg,logo,ink,paper};
