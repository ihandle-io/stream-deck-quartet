'use strict';
const {txt,svg,icon}=require('./faces.cjs');
const {city,zones}=require('./art.cjs');
const t=require('./cal-time.cjs');
const levels=['Year','3 months','Month','Day','Hour'];
const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const days='Mon Tue Wed Thu Fri Sat Sun'.split(' ');
const peach='#FFBB72',mint='#78ECC2',ice='#9ACFFF',white='#F4F7FF',slate='#B5C9DA',ink='#101924',dim='#738AA3',bg='#0C1420',rose='#FF9A9F';
const two=n=>String(n).padStart(2,'0'),md=d=>+d.slice(8),mo=d=>+d.slice(5,7)-1;
const monthLabel=d=>months[mo(d)],short=d=>md(d)+' '+monthLabel(d),wd=d=>days[t.weekday(d)];
const stamp=n=>two(Math.floor(n/60))+':'+two(n%60);
const box=(x,y,w,h,r,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>';
const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const col=e=>/^#[0-9a-f]{6}$/i.test(e?.color)?e.color:ice;
function title(e){return String(e.title||'').normalize('NFC').replace(/\s+/g,' ').trim()||'Busy'}
function split(str,limit,count){
 const chars=Array.from(str);const out=[];
 while(chars.length&&out.length<count){
   if(chars.length<=limit){out.push(chars.join(''));break}
   if(out.length===count-1){out.push(chars.slice(0,limit-1).join('')+'…');break}
   const last=chars.lastIndexOf(' ',limit);
   out.push(chars.splice(0,last>0?last:limit).join('').trim());
   while(chars[0]===' ')chars.shift();
 }
 return out;
}
function textLines(lines,c=white,base=50,size=20){
 return lines.map((str,i)=>txt(str,base+(i-(lines.length-1)/2)*(size+3)+size*.33,size,c,92)).join('');
}
function windowFor(s){
 const m=t.month(s.day),level=s.level;
 const from=level===0?s.day.slice(0,4)+'-01-01':level===1?t.shift(m,-mo(m)%3,'month'):m;
 return {from,to:t.shift(from,level===0?12:level===1?3:1,'month')};
}
function eventsFor(s){
 const list=s.byDay.get(s.day)||[];
 if(s.level!==4)return list;
 const h=s.hour*60;
 return list.filter(e=>e.allDay||e.lo<h+60&&e.hi>h);
}
function range(e){return e.allDay?'All day':stamp(e.lo)+'–'+stamp(e.hi)}
function view(s,now=Date.now()){
 const {day,level,hour,status,byDay}=s,zone=zones[s.zoneId];
 const here=t.wall(now,zone),today=here.day,year=day.slice(0,4);
 const ready=status==='ready',month=t.month(day),data=byDay.get(day)||[],events=eventsFor(s);
 const event=events[Math.min(s.ix,events.length-1)];
 const keys=Array(36),panels=[],targets=Array(36);
 const put=(n,body,color,action='noop',value)=>{
   const slot=n%8+9*Math.floor(n/8);
   keys[slot]=svg(body,color);targets[slot]=[action,value];
 };
 const button=(row,label,sub,c,act,ico=null)=>{
   const i=row*9+8;
   keys[i]=svg((ico?icon(ico,31,9,38,c,2):txt(sub,32,20,c))+
     txt(label,ico?78:70,ico?22:24,white,90)+(row===0?txt(level===0?'To month':s.expanded?'Close':'Zoom out',91,13,c):''),'#172437');
   targets[i]=[act];
 };
 const lines=(top,main,bottom,c=ice)=>txt(top,23,16,c)+txt(main,61,28,white)+txt(bottom,87,16,slate);
 const summary=from=>{
   let count=0;for(let i=0;i<t.days(from);i++)if(byDay.has(t.shift(from,i)))count++;
   return ready?count+' busy '+(count===1?'day':'days'):'';
 };
 const markers=(list,y,c)=>{
   let count=Math.min(4,list.length),str='';
   for(let j=0;j<count;j++)str+=dot(50+(j-(count-1)/2)*13,y,4.7,c||col(list[j]));
   return str;
 };
 const info=({ask:'Link events',denied:'No access',restricted:'Restricted',loading:'Loading',waiting:(process.platform==='win32'?'Check PC':'Check Mac'),error:'Retry'})[status]||'Calendar';
 const blank=ready?'Free':status==='loading'?'…':'—';
 const label=level===0?year:level===1?'Q'+(Math.floor(mo(day)/3)+1)+' '+year:level===2?monthLabel(day)+' '+year:level===3?short(day):two(hour)+':00';
 button(0,label,s.expanded?'Event':levels[level],peach,'out');
 button(1,'Today','',mint,'today','clock');
 button(2,ready?'Calendar':info,'',ready?ice:peach,'link',ready?'desk':'plus');
 button(3,'Back','',peach,'back','back');
 if(level===0){
   for(let j=0;j<12;j++){
     const d=year+'-'+two(j+1)+'-01',selected=j===mo(day);
     const surface=selected?'#462C1D':j%2?'#101F32':bg;
     put(j*2,lines('Q'+(1+Math.floor(j/3)),months[j],summary(d),selected?peach:ice),surface,'month',d);
     let heat='';
     for(let q=0;q<t.days(d);q++){
       const date=t.shift(d,q),k=q+t.weekday(d),x=11+(k%7)*13,y=16+Math.floor(k/7)*13;
       const color=date===day?peach:date===today?mint:byDay.has(date)?ice:'#34465B';
       heat+=box(x-5,y-5,10,10,2.4,color);
     }
     put(j*2+1,heat,surface,'month',d);
   }
   for(let j=0;j<4;j++){
     const start=year+'-'+two(3*j+1)+'-01';
     const color=j===Math.floor(mo(day)/3)?'#21443E':'#142E30';
     put(24+j*2,txt('QUARTER',30,15,mint)+txt('Q'+(j+1),76,39,white),color,'quarter',start);
     put(25+j*2,txt(months[3*j],38,24,white)+txt('to '+months[3*j+2],72,20,mint),color,'quarter',start);
   }
 }else if(level===1){
   const {from}=windowFor(s);
   put(0,lines('YEAR',year,'Overview',peach),'#442B19','out');
   for(let w=0;w<7;w++)put(w+1,txt(days[w],60,27,w>4?peach:slate),'#162232','weekday',w);
   for(let i=0;i<3;i++){
     const start=t.shift(from,i,'month'),selected=start===month;
     put(8+i*8,lines(year,monthLabel(start),summary(start),selected?peach:mint),selected?'#442B19':'#10292E','month',start);
     for(let w=0;w<7;w++){
       let content='',nearest='',best=100;
       for(let n=(w-t.weekday(start)+7)%7;n<t.days(start);n+=7){
         const d=t.shift(start,n),r=Math.floor((n+t.weekday(start))/7),y=8.5+r*16.5;
         const chosen=d===day,sel=chosen||d===today;
         if(sel)content+=box(28,y-7.9,44,16,6,chosen?peach:mint);
         content+=txt(String(n+1),y+5.25,15.7,sel?ink:w>=5?peach:white,37);
         if(byDay.has(d))content+=dot(81,y,3.8,col(byDay.get(d)[0]));
         if(Math.abs(n+1-md(day))<best){nearest=d;best=Math.abs(n+1-md(day))}
       }
       put(9+i*8+w,content,selected?'#213043':bg,'date',nearest);
     }
   }
 }else if(level===2){
   for(let n=0;n<31;n++){
     if(n>=t.days(month)){
       const d=t.shift(month,n);
       put(n,txt(monthLabel(d),31,17,dim)+txt(String(md(d)),72,33,dim),'#0A111B','date',d);continue;
     }
     const d=t.shift(month,n),list=byDay.get(d)||[],selected=d===day,current=d===today,weekend=t.weekday(d)>=5;
     const fg=selected?ink:current?mint:weekend?peach:white;
     let markup=txt(wd(d).toUpperCase(),23,17,selected?ink:current?mint:weekend?peach:slate)+txt(String(n+1),70,45,fg);
     if(current)markup+=box(7,8,7,18,3,selected?ink:mint);
     if(list.length)markup+=markers(list,87,selected?ink:undefined);
     else if(selected)markup+=txt(current?'Today':'Selected',91,13,ink);
     put(n,markup,selected?peach:current?'#0E3B33':weekend?'#281F21':n%2?'#101E2E':bg,'day',d);
   }
   put(31,lines('DAY',short(day),ready?data.length+(data.length===1?' event':' events'):info,mint),'#123432','day',day);
 }else if(level===3){
   for(let h=0;h<24;h++){
     const list=data.filter(e=>!e.allDay&&e.lo<(h+1)*60&&e.hi>60*h);
     const selected=h===hour,at=day===today&&here.hour===h;
     const skip=t.wall(t.instant(day,h,0,zone),zone).hour!==h;
     let markup=txt(two(h)+':00',32,24,selected?ink:at?mint:white,89);
     if(list.length){
       markup+=txt(split(title(list[0]),10,1)[0],61,17,selected?ink:white,91);
       for(let k=0;k<Math.min(3,list.length);k++){
         const e=list[k],start=Math.max(0,e.lo-h*60),length=Math.min(60,e.hi-h*60)-start;
         markup+=box(6+start*88/60,72+k*8,Math.max(3,88*length/60),6,2,selected?ink:col(e));
       }
     }else markup+=txt(skip?'DST':blank,72,17,selected?ink:dim);
     if(at)markup+=box(6,5,88,3,1.5,selected?ink:mint);
     put(h,markup,selected?peach:at?'#164539':list.length?'#1B304B':h<7||h>20?'#090F18':bg,'hour',h);
   }
   const offset=Math.floor(s.ix/4)*4;
   for(let k=0;k<4;k++){
     const idx=k+offset,e=events[idx],n=24+k*2;
     if(e){
       const color=idx===s.ix?'#17453D':'#1C293D';
       put(n,box(6,6,88,5,2,col(e))+txt(e.allDay?'All day':stamp(e.lo),48,23,white)+txt(e.allDay?'':stamp(e.hi),77,18,slate),color,'event',idx);
       put(n+1,textLines(split(title(e),9,4),white,49,18),color,'event',idx);
     }else {
       const words=k===0?[ready?'No events':info,ready?'Today':status==='ask'?(process.platform==='win32'?'On PC':'On Mac'):'Events']:[wd(day),short(day)];
       put(n,txt(k===0?words[0]:'·',57,17,k===0?slate:dim),bg,k===0&&!ready?'link':'noop');
       put(n+1,txt(k===0?short(day):'·',57,17,dim),bg);
     }
   }
 }else{
   const h=hour*60;
   for(let k=0;k<4;k++){
     const start=h+15*k;
     const group=events.filter(e=>!e.allDay&&e.lo<start+15&&e.hi>start);
     const active=Math.floor(s.minute/15)===k;
     const surface=active?'#442C1C':group.length?'#19374A':bg;
     put(2*k,txt(stamp(start),58,25,active?peach:white),surface,'quarterHour',k);
     put(2*k+1,txt(group.length?group.length+' busy':blank,55,21,group.length?ice:mint)+markers(group,76),surface,'quarterHour',k);
   }
   if(s.expanded&&event){
     const parts=split(title(event),9,21);
     const start=t.wall(event.start,zone),end=t.wall(event.end,zone);
     const mins=Math.max(1,Math.round((event.end-event.start)/60000));
     const duration=mins<60?mins+' min':Math.floor(mins/60)+'h'+(mins%60?' '+two(mins%60):'');
     const time=v=>stamp(v.hour*60+v.minute);
     for(let r=0;r<3;r++){
       const n=8+r*8;
       if(r<2){
         const when=r?end:start;
         put(n,event.allDay?txt(r?short(day):'All day',58,22,peach):
           lines(r?'ENDS':'STARTS',time(when),short(when.day),col(event)),'#19283B','close');
       }else put(n,txt('Close',59,22,peach),'#40291D','close');
       if(r===1&&parts.length<=7){
         for(let j=0;j<7;j++){
           const idx=Math.floor(j/2),at=idx<3?t.wall(event.start,zones[idx]):null;
           const surface=idx===s.zoneId?'#133C38':idx===1?'#18283B':bg;
           const text=j===6?lines('LENGTH',event.allDay?'All day':duration,'',mint):
             j%2===0?txt(city[idx],58,22,slate):txt(event.allDay?'All day':time(at),49,24,mint)+txt(event.allDay?short(day):short(at.day),77,17,slate);
           put(n+1+j,text,surface,'close');
         }
       }else if(r===2&&parts.length<=14){
         put(25,lines('EVENT',String(s.ix+1),'of '+events.length,ice),'#15263B','close');
         for(let j=0;j<6;j++){
           const y=49,ratio=(now-event.start)/(event.end-event.start),p=Math.max(0,Math.min(1,ratio*6-j));
           const x=ratio*6-j;
           const caption=event.allDay?'':j===0?time(start):j===5?time(end):'';
           put(n+2+j,box(0,y-3,100,6,0,'#384D67')+box(0,y-3,p*100,6,0,col(event))+
             (x>=0&&x<1?dot(x*100,y,8,mint)+txt('Now',32,16,mint):'')+
             (caption?txt(caption,81,18,slate):''),bg,'close');
         }
       }else for(let k=0;k<7;k++)put(n+1+k,txt(parts[r*7+k]||'',59,27,white),r%2?bg:'#123A38','close');
     }
   }else{
     const offset=Math.floor(s.ix/3)*3;
     for(let r=0;r<3;r++){
       const n=8+r*8,i=r+offset,e=events[i],surface=s.ix===i?'#133C38':'#122134';
       if(e){
         put(n,box(6,6,88,5,2,col(e))+txt(e.allDay?'All day':stamp(e.lo),54,23,white)+txt(e.allDay?'':stamp(e.hi),81,19,slate),surface,'expand',i);
         const parts=split(title(e),8,7);
         for(let k=0;k<7;k++)put(n+k+1,txt(parts[k]||'',59,26,white,93),surface,'expand',i);
       }else{
         if(r===2){
           for(const [delta,side] of [[-1,0],[1,4]]){
             const local=t.wall(t.instant(day,hour,s.minute,zone)+delta*3600000,zone);
             const labels=delta<0?['<','Earlier',two(local.hour)+':00',short(local.day)]:[short(local.day),two(local.hour)+':00','Later','>'];
             for(let k=0;k<4;k++)put(n+side+k,txt(labels[k],58,22,k===(side?1:2)?white:ice),side?'#162438':'#121E2E',side?'next':'prev');
           }
         }else{
           const msg=r===0?[wd(day),short(day),stamp(h),ready?'No':'Check',ready?'events':'access','','','']:['','Berlin',stampLocal(0),'São Paulo',stampLocal(1),'New York',stampLocal(2),''];
           for(let k=0;k<8;k++)put(n+k,txt(msg[k],57,20,r===1&&k%2===0?mint:slate),bg,r===0&&!ready?'link':'noop');
         }
       }
     }
   }
 }
 function stampLocal(i){const v=t.wall(t.instant(day,hour,s.minute,zone),zones[i]);return two(v.hour)+':'+two(v.minute)}
 const dials=[
   ['CITY',city[s.zoneId],two(here.hour)+':'+two(here.minute)+'  ·  Local',mint],
   ['ZOOM',levels[level],'–    /    +',peach],
   ['DATE',short(day),wd(day)+'  ·  '+year,ice],
   ['HOUR',two(hour)+':'+two(s.minute),city[s.zoneId],slate],
   [ready?'EVENTS':'CALENDAR',event?split(title(event),17,1)[0]:ready?'None':info,event?range(event):ready?(level===4?'This hour':'This day'):status==='ask'?'Press to link':(process.platform==='win32'?'On PC':'On Mac'),event?col(event):mint],
   ['BROWSE',level===0?'1 year':level===1?'3 months':level===2?'1 month':level===3?'1 day':'1 hour','Press for now',peach]
 ];
 for(const [top,main,footer,c] of dials){
   panels.push(svg(box(0,12,1,76,0,'#2C4255')+txt(top,21,16,c,185,100)+txt(main,60,34,white,184,100)+txt(footer,88,18,slate,181,100),bg,true));
 }
 return {keys,panels,targets};
}
module.exports={levels,view,eventsFor,windowFor};
