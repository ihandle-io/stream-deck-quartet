'use strict';
const win=process.platform==='win32';
const font=require('./glyphs.json');
const {forecast:home}=require('./settings.cjs');
const homeHour=new Intl.DateTimeFormat('en-GB',{timeZone:home.zone,hour:'2-digit',hourCycle:'h23'});
const {tint,backdrop,paint}=require('./signal-colors.cjs');
const {icon,paths,skyline,zones,city}=require('./art.cjs');
const green='#49C047', light='#80EA82', cream='#FFC078', white='#F4F7FF', slate='#C9D7E8', coral='#FF8B81', mint='#5DE2B1';
const finite=Number.isFinite;
const decimal=(v,d=0)=>finite(v)?v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}):'–';
const num=(v,suffix='',digits=0)=>finite(v)?decimal(v,digits)+suffix:'–';
const pad=n=>String(n).padStart(2,'0');
const cap=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
function txt(s,y,fs,color=white,width=91,cx=50) {
 const chars=Array.from(String(s)).map(x=>font[x]||font['?']);
 const w=chars.reduce((a,g)=>a+g[0]-38,0)+38;
 const k=Math.min(fs/2048,width/w);
 let x=0,out='';
 for(const [aw,path] of chars){if(path)out+='<path transform="translate('+x+' 0)" d="'+path+'"/>';x+=aw-38}
 return '<g fill="'+color+'" transform="translate('+(cx-w*k/2).toFixed(3)+' '+y+') scale('+k+' '+(-k)+')">'+out+'</g>';
}
function svg(g,bg='#0B1018',wide=false){
 const w=wide?200:100;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+(wide?200:144)+'" height="'+(wide?100:144)+'" viewBox="0 0 '+w+' 100"><rect width="'+w+'" height="100" fill="'+bg+'"/>'+g+'</svg>';
}
function graph(arr,id,max){
 if(!arr||!arr.length)return '';
 let values=arr.map(n=>finite(n)?n:0);
 if(values.length===1)values.push(values[0]);
 const end=Math.max(1,...values),top=max||end*1.1;
 let p=values.map((h,i)=>(5+90*i/(values.length-1)).toFixed(1)+','+(92-cap(h/top,0,1)*24).toFixed(1)).join(' ');
 const {defs,color}=paint(id,0,top,92,68);
 return defs+'<polygon points="5,95 '+p+' 95,95" fill="'+color+'" fill-opacity="0.22"/><polyline fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="'+p+'"/>';
}
const metrics={cpu:'CPU',ram:'RAM',gpu:'GPU',cputemp:'CPU °C',gputemp:'GPU °C',fps:'FPS',down:'↓ Mbps',up:'↑ Mbps',mac:win?'PC':'MAC'};
const quotes={eur:'EUR/BRL',usd:'USD/BRL',eurusd:'EUR/USD',btc:'BTC/USD',ibov:'IBOV',dow:'DOW',stoxx:'STOXX 600',gold:'GOLD',ant:'ANT'};
const isForex=id=>['eur','usd','eurusd'].includes(id);
const cities=['berlin','spcity','nyc'], weather=['outside','rain','range','uv','air'];
const audio=['mic','output','mix','slack','chrome'];
const order=[...Object.keys(metrics),...Object.keys(quotes),'date',...cities,...weather,'focus','dial','code','call','notes','awake',...audio,'recap','usage','model','effort','speed'];
const formatters=zones.map(timeZone=>new Intl.DateTimeFormat('en-GB',{timeZone,weekday:'short',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
const parts=(t,i)=>Object.fromEntries(formatters[i].formatToParts(t).map(k=>[k.type,k.value]));
const delta=v=>v===0?'Now':(v>0?'+':'-')+Math.floor(Math.abs(v)/60)+':'+pad(Math.abs(v)%60);
const actions={
 code:['Code','code',light],call:['Call','call',mint],focus:['Focus','focus',cream],gpt:['ChatGPT','chat','#AFCEFF'],codex:['Codex','codex',white],notes:['Notes','notes','#FFDE84'],awake:['Awake','awake','#8FE1DB'],desk:['Desktop','desk',slate],sleep:['Sleep','moon','#CBC6FF'],
 back:['Back','back'],chat:['New chat','plus'],dictate:['Dictate','mic'],send:['Recap','send'],stop:['Stop','stop',coral],usage:['Usage','bars'],model:['Model','model'],effort:['Effort','focus'],speed:['Speed','speed'],quiet:['In call','call',white],restore:['Restore','tile',cream]
};
function shortcut(id){let [title,mark,c='#CABBFF']=actions[id];return svg(icon(mark,26,13,48,c,1.8)+txt(title,85,20,c),id==='quiet'?'#135745':'#111923')}
// The six regions use the same normalized position behind their labels.
// Read confirmed values (including external volume changes), never tick counts.
const channels={
 mic:['Mic','mic','#A3F7A3','#0E201A','#126039'],
 output:['Output','sound','#91E3FF','#0C1C29','#0A5277'],
 mix:[win?(process.env.MERIDIAN_MIX_PROCESS?'App mix':'Active app'):'All audio','mixer','#C9CEFF','#181B2C','#414991'],
 slack:['Slack','slack','#FFC2E7','#291829','#793358'],
 chrome:['Chrome','chrome','#9AF6DA','#0D2223','#065F56']
};
function dialBackground(position,bg,fill){
 const f=finite(position)?cap(position,0,1):0;
 const rect=color=>'<rect x="7" y="7" width="186" height="86" rx="14" fill="'+color+'"/>';
 if(f===0||f===1)return rect(f?fill:bg);
 // Both stops are inside the same rounded rectangle, so the corners stay clean.
 const edge=Math.round(f*100000),id='level'+fill.slice(1)+'_'+edge;
 return '<defs><linearGradient id="'+id+'" x1="0" x2="1" y1="0" y2="0">'+
   '<stop offset="'+Math.max(0,f-.002).toFixed(5)+'" stop-color="'+fill+'"/>'+
   '<stop offset="'+Math.min(1,f+.002).toFixed(5)+'" stop-color="'+bg+'"/>'+
   '</linearGradient></defs>'+rect('url(#'+id+')');
}
// Inter has proportional digits. Keep a single 32 px scale and baseline,
// centering each glyph in its own column. Only 100–120 use the narrow leading 1.
function timerValue(minutes,seconds){
 const k=32/2048;
 function at(c,center){
  const [width,path]=font[c];
  return '<path transform="translate('+(center/k-width/2)+' 0)" d="'+path+'"/>';
 }
 const m=pad(minutes%100);
 let row=(minutes>=100?at('1',70):'')+at(m[0],88)+at(m[1],110);
 if(seconds===undefined)row+=at('m',138)+at('i',157)+at('n',172);
 else{
  const s=pad(seconds);
  row+=at(':',126)+at(s[0],142)+at(s[1],164);
 }
 return '<g fill="'+white+'" transform="translate(0 76) scale('+k+' '+(-k)+')">'+row+'</g>';
}
function panel(title,mark,value,accent,bg,position=0,fill=bg,muted=false){
 const block=dialBackground(position,bg,fill);
 const dot='<circle cx="40" cy="50" r="24" fill="'+accent+'" fill-opacity="0.13"/>';
 let glyph=icon(mark,25,35,30,accent,mark==='slack'||mark==='pause'?3:1.9);
 if(muted)glyph+='<path d="M25 35L55 65" stroke="'+bg+'" stroke-width="8"/><path d="M25 35L55 65" stroke="'+accent+'" stroke-width="4" stroke-linecap="round"/>';
 const readout=typeof value==='function'?value():txt(value,76,37,white,112,126);
 return svg(block+dot+glyph+txt(title,39,22,accent,112,126)+readout,'#06090E',true);
}
function channel(id,data){
 const [name,mark,c,bg,fill]=channels[id];
 if(!data)return panel(name,mark,'–',slate,'#17202B');
 if(!data.available)return panel(name,mark,'Offline',slate,'#17202B');
 if(data.muted)return panel(name,mark,'MUTE','#FFC1B9','#42131F',data.level/100,'#922736',true);
 return panel(name,mark,num(data.level,'%'),c,bg,data.level/100,fill);
}
function quota(s){
 const accent='#CABBFF', bg='#111923';
 const display=(top,center,bottom,c=white)=>svg(txt(top,24,18,accent)+txt(center,63,34,c)+txt(bottom,87,16,accent),bg);
 if(!s.limits)return shortcut('usage');
 if(!s.limits.length)return display('Usage','–','Hold to retry');
 const label=w=>w.mins===10080?'Week':w.mins===1440?'Day':w.mins%60===0?w.mins/60+'h':w.mins+'m';
 const [first,second]=s.limits;
 if(s.usageView===1){
  const at=w=>new Date(w.reset).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  if(second){
   const line=w=>label(w)+' '+new Date(w.reset).toLocaleDateString('en-GB',{day:'2-digit',month:'2-digit'})+' '+at(w);
   return svg(txt('Reset',24,18,accent)+txt(line(first),54,18,white)+txt(line(second),82,18,white),bg);
  }
  const when=new Date(first.reset);
  return display('Reset',at(first),when.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}));
 }
 const used=s.usageView===2;
 const percent=w=>Math.round(used?w.used:100-w.used)+'%';
 if(second)return display(used?'Used':'Left',label(first)+' '+percent(first),label(second)+' '+percent(second));
 return display('Usage',percent(first),label(first)+(used?' used':' left'),first.used>=90?coral:white);
}
function face(id,state,now=Date.now()){
 const notice=state.chatNotice?.[id];
 if(notice){
  const [a,b]=notice.title, hue=notice.good?mint:cream;
  return svg(txt(actions[id==='recap'?'send':id][0],24,18,'#CABBFF')+txt(a,56,24,white)+txt(b,83,22,hue),'#111923');
 }
 if(id==='usage')return quota(state);
 if(id==='recap')return shortcut('send');
 if(['model','effort','speed'].includes(id))return shortcut(id);
 const {stats:s,history,markets,days,alt,shift,base,forecast,mode,minutes,remaining,until,finished}=state;
 const detail=alt.has(id);
 if(id==='mac'){
  const dots=['cpu','ram','gpu'].map((k,i)=>'<circle cx="'+(56+13*i)+'" cy="19" r="4.3" fill="'+tint(k,s[k])+'"/>').join('');
  return svg(txt(win?'PC':'SYS',25,18,light,40,26)+dots+txt(win?'Windows':'Mac',63,36)+txt(num(s.ramTotalGB,' GB'),87,17,light),'#0C311F');
 }
 if(id in metrics){
  const k=({cputemp:'cpuTemp',gputemp:'gpuTemp'})[id]||id;
  const arr=history[k]||[], n=detail&&arr.length?Math.max(...arr):s[k];
  let title=metrics[id], value, bound=100;
  const col=tint(id,n);
  if(id==='fps'&&!finite(s.fps)){
    if(detail||(win&&!finite(s.battery)))return svg(txt('FPS',25,20,light)+txt('–',61,36)+txt(win?'No feed':'No game',86,17,slate));
    const c=tint('battery',s.battery);
    return svg(txt('POWER',25,18,c)+txt(num(s.battery,'%'),62,34,c)+txt(finite(s.battery)?(s.plugged?'Plugged':'Battery'):'Waiting',88,17,slate),backdrop('battery',s.battery));
  }
  if(id==='down'||id==='up'){value=num(n,'',n<1?2:n<100?1:0);bound=null}
  else if(id==='ram'&&detail){title='Used';value=num(s.ramGB,' GB',1)}
  else if(id==='fps'){value=detail&&n>0?num(1000/s.fps,' ms',1):num(n);bound=null}
  else value=num(n,id.endsWith('temp')?'°':'%');
  if(detail&&!['ram','fps'].includes(id))title=title.split(' ')[0]+' peak';
  return svg(txt(title,25,19,col)+txt(value,61,34,col)+graph(arr,id,bound),backdrop(id,n));
 }
 if(id in quotes){
  const q=markets[id],fx=isForex(id)||id==='btc',converted=fx&&base!==1;
  let name=quotes[id],price='–',foot='Loading',c=slate;
  if(q){
   const amount=converted?base:1;
   const precision = id==='eurusd' ? (converted ? 2 : 4) : id==='gold' ? (detail ? 4 : 2) : ['eur','usd','ant'].includes(id) ? 2 : id==='stoxx' ? 1 : 0;
   price=decimal(q.price*amount,precision);
   if(converted){name=decimal(amount)+' '+name.split('/')[0];foot=quotes[id].split('/')[1];c=light}
   else if(id==='gold'){foot='USD/g';c=cream}
   else{
    const ch=detail?q.week:q.change;
    foot=finite(ch)?(detail?'1W ':'')+(ch>0?'+':'')+decimal(ch,2)+'%':'–';
    c=!finite(ch)||ch===0?slate:ch>0?mint:coral;
   }
   if(state.old.has(id)){foot='Saved';c=cream}
   else if(now-q.time>20*3600000&&!converted&&!detail){let d=parts(q.time,0);foot=d.day+' '+d.month;c=cream}
   if(id==='gold' && foot!=='USD/g')name='GOLD · $/g';
  }else if(state.tried)foot=require('./settings.cjs').marketFile?'No data':'Add data';
  if(state.showTime===id&&q){const d=parts(q.time,0);name=d.day+' '+d.month;price=d.hour+':'+d.minute;foot='Berlin';c=cream}
  return svg(txt(name,24,18.5,slate)+txt(price,60,30)+txt(foot,86,19,c));
 }
 if(id==='date'||cities.includes(id)){
  const ts=now+shift*60000,day=parts(ts,0);
  if(id==='date')return svg(txt(day.weekday.toUpperCase(),24,18,'#402713')+txt(day.day,66,44,'#1D1B1B')+txt(shift?delta(shift):day.month.toUpperCase(),90,18,'#3B2615'),'#FFBB72');
  const i=cities.indexOf(id),d=parts(ts,i);
  let g=txt(city[i],23,19,cream)+txt(d.hour+':'+d.minute,56,30,shift?'#A1F0A1':white);
  if(d.day===day.day)g+='<g transform="translate(0 26) scale(1 0.72)"><path d="'+skyline[i]+'" stroke="'+cream+'" stroke-linejoin="round" stroke-width="'+(i===1?2.45:1.6)+'" fill="'+(i===1?'none':cream)+'" fill-opacity="0.72"/><path d="M1 94H99" stroke="'+cream+'" stroke-width="2"/></g>';
  else g+=txt(d.weekday+' '+d.day,85,18,cream);
  return svg(g);
 }
 if(weather.includes(id)){
  const w=days[forecast]||{},i=weather.indexOf(id);
  const title=[state.weatherOld?'Saved':forecast?'Tomorrow':home.label,'Rain','Lo / Hi','UV','EU AQI'][i];
  const val=[num(w.temp,'°'),num(w.rain,'%'),num(w.lo,'°')+'/'+num(w.hi,'°'),num(w.uv,'',1),num(w.aqi)][i];
  const hour=Number(homeHour.format(now));
  const night=w.isDay===0||(w.isDay==null&&!forecast&&(hour<7||hour>18));
  const sun=night?'moon':'sun';
  const mark=[w.code===0?sun:w.code>=51?'rain':'cloudy','rain','range','sun','wind'][i];
  const c=[cream,'#77D3FF','#A2D0FC','#FFCC6E',w.aqi>80?coral:w.aqi>40?cream:'#82E2C7'][i];
  return svg(txt(title,23,18,c)+icon(mark,34,29,32,c,1.9)+txt(val,90,29));
 }
 if(id==='focus'){
  if(state.focusSettings)return svg(icon('focus',26,13,48,cream)+txt('Settings',85,19,cream),'#211F39');
  if(win&&state.focusOn===false)return svg(icon('focus',26,13,48,cream)+txt('DND off',85,19,cream),'#211F39');
  if(state.focusBusy)return svg(icon('focus',26,13,48,cream)+txt('Setting',85,19,cream),'#211F39');
  if(state.focusError)return svg(icon('focus',26,13,48,coral)+txt('Retry',85,20,coral),'#391623');
  if(state.focusOn)return svg(icon('focus',26,13,48,'#29203C')+txt(win?'DND on':'Focus on',85,19,'#29203C'),'#CABBFF');
  return svg(icon('focus',26,13,48,'#CABBFF')+txt(win?'DND':'Focus',85,20,'#CABBFF'),'#16192B');
 }
 if(id==='awake'&&state.awakeUntil){
   const min=Math.max(1,Math.ceil((state.awakeUntil-now)/60000));
   return svg(icon('awake',26,12,48,'#102926')+txt(min+' min',85,20,'#102926'),'#8FE1DB');
 }
 if(audio.includes(id))return channel(id,state.audio?.[id]);
 if(id==='dial'){
  if(mode==='fx')return panel('Convert','fx','×'+decimal(base),cream,'#291F17',(base-1)/9999,'#744512');
  if(mode==='clock')return panel('Time','clock',delta(shift),cream,'#291F17',(shift+720)/1440,'#744512');
  const secs=until?Math.max(0,Math.ceil((until-now)/1000)):remaining;
  const active=!!(until||remaining);
  const label=()=>active?timerValue(Math.floor(secs/60),secs%60):timerValue(minutes);
  if(finished)return panel('Timer','timer','Done',light,'#0E201A');
  // Before starting, show the knob setting. During a run, show time left.
  const position=active?secs/(state.timerTotal||minutes*60):minutes/120;
  return panel(until?'Running':remaining?'Paused':'Timer',until?'pause':remaining?'play':'timer',label,until?'#A3F7A3':cream,until?'#0E201A':'#291F17',position,until?'#126039':'#744512');
 }
 return shortcut(id);
}
module.exports={isForex,face,shortcut,svg,txt,icon,actions,metrics,quotes,order,weather,cities,cap,audio,channel,dialBackground};
