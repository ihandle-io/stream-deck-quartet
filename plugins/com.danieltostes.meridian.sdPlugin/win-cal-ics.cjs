'use strict';
// Local-only iCalendar parsing, in a disposable worker. Neither ATTACH nor
// URL, organizer, alarm or other embedded content is followed or executed.
const fs=require('node:fs');
const {workerData,parentPort}=require('node:worker_threads');
const ICAL=require('./win-cal-ical.cjs');
const time=require('./cal-time.cjs');
const DAY=86400000;
const aliases=new Map(Object.entries({
 'W. Europe Standard Time':'Europe/Berlin','Central Europe Standard Time':'Europe/Budapest',
 'Romance Standard Time':'Europe/Paris','GMT Standard Time':'Europe/London',
 'E. South America Standard Time':'America/Sao_Paulo','Eastern Standard Time':'America/New_York',
 'Central Standard Time':'America/Chicago','Mountain Standard Time':'America/Denver',
 'Pacific Standard Time':'America/Los_Angeles','India Standard Time':'Asia/Kolkata',
 'Tokyo Standard Time':'Asia/Tokyo','China Standard Time':'Asia/Shanghai','AUS Eastern Standard Time':'Australia/Sydney'
}));
const colors=['#73DBBD','#FFB36B','#8DC5FF','#ECA0FF','#F99096','#F9CF57'];
const pad=n=>String(n).padStart(2,'0');
const day=v=>String(v.year).padStart(4,'0')+'-'+pad(v.month)+'-'+pad(v.day);
const wallMs=v=>Date.UTC(v.year,v.month-1,v.day,v.hour,v.minute,v.second);
const zoneFor=(prop,fallback)=>prop?.getParameter('tzid')||fallback;
function ms(v,zone){
  if(v.zone===ICAL.Timezone.utcTimezone)return wallMs(v);
  if(!v.isDate&&v.zone?.component)return v.toUnixTime()*1000;
  zone=String(zone).replace(/^\/(?:[^/]+\/)*?(?=(?:America|Europe|Asia|Australia|Pacific|Atlantic|Africa|Indian)\/)/,'');
  return time.instant(day(v),v.hour,v.minute,aliases.get(zone)||zone)+v.second*1000;
}
function color(c,base){
  const hex=String(c.getFirstPropertyValue('color')||c.getFirstPropertyValue('x-apple-calendar-color')||'');
  return /^#[a-f\d]{6}([a-f\d]{2})?$/i.test(hex)?hex.slice(0,7).toUpperCase():base;
}
function text(value){
  return String(value||'Busy').replace(/[\x00-\x1F\x7F]+/g,' ').trim().slice(0,240)||'Busy';
}
const cancelled=c=>String(c.getFirstPropertyValue('status')).toUpperCase()==='CANCELLED';
function read({files,from,to,zone}){
  const events=[],seen=new Set();
  let total=0,steps=0;
  for(const [index,file] of files.entries()){
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>16*1024*1024||(total+=stat.size)>32*1024*1024)throw Error('Size limit');
    const data=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim();
    if(!/^BEGIN:VCALENDAR\s/i.test(data)||!/END:VCALENDAR$/i.test(data))throw Error('Calendar expected');
    const parsed=ICAL.parse(data);
    for(const node of (typeof parsed[0]==='string'?[parsed]:parsed)){
      if(node[0]!=='vcalendar')throw Error('Calendar expected');
      const calendar=new ICAL.Component(node);
      if(String(calendar.getFirstPropertyValue('method')).toUpperCase()==='CANCEL')continue;
      const base=color(calendar,colors[index%colors.length]);
      const home=calendar.getFirstPropertyValue('x-wr-timezone')||zone;
      const groups=new Map();
      for(const c of calendar.getAllSubcomponents('vevent')){
        const uid=c.getFirstPropertyValue('uid')||Symbol();
        if(!groups.has(uid))groups.set(uid,{exceptions:[]});
        const pack=groups.get(uid);
        if(c.hasProperty('recurrence-id'))pack.exceptions.push(c);
        else if(!pack.master||Number(c.getFirstPropertyValue('sequence')||0)>=Number(pack.master.getFirstPropertyValue('sequence')||0))pack.master=c;
      }
      for(const [uid,{master,exceptions}] of groups){
        if(master&&cancelled(master))continue;
        const mainZone=zoneFor(master?.getFirstProperty('dtstart'),home);
        const replacements=new Map();
        for(const ex of exceptions){
          const id=ex.getFirstProperty('recurrence-id'),v=id.getFirstValue();
          if(String(id.getParameter('range')).toUpperCase()==='THISANDFUTURE')throw Error('Range override unsupported');
          const when=ms(v,v.isDate?zone:zoneFor(id,mainZone));
          replacements.set(when,ex);
        }
        // Detached instances are independent: a changed date can move an
        // occurrence into this window even if its original was far outside.
        for(const c of [master,...replacements.values()]){
          if(!c||cancelled(c))continue;
          const dt=c.getFirstProperty('dtstart'),startDate=dt?.getFirstValue();
          if(!startDate)throw Error('Missing start');
          const allDay=!!startDate.isDate,z=allDay?zone:zoneFor(dt,mainZone);
          const de=c.getFirstProperty('dtend'),endDate=de?.getFirstValue(),duration=c.getFirstPropertyValue('duration');
          const baseStart=ms(startDate,z);
          const dayCount=allDay?(endDate?(wallMs(endDate)-wallMs(startDate))/DAY:duration?duration.toSeconds()/86400:1):0;
          const durationMs=allDay?dayCount*DAY:endDate?ms(endDate,zoneFor(de,z))-baseStart:duration?duration.toSeconds()*1000:0;
          if(!Number.isFinite(durationMs)||durationMs<0||(allDay&&(!Number.isInteger(dayCount)||!dayCount)))throw Error('Invalid span');
          const title=/^(private|confidential)$/i.test(c.getFirstPropertyValue('class')||master?.getFirstPropertyValue('class')||'')?'Busy':
            text(c.getFirstPropertyValue('summary')||master?.getFirstPropertyValue('summary'));
          const tone=color(c,base);
          const excluded=new Set(),skipDays=new Set();
          for(const ex of c.getAllProperties('exdate'))for(const v of ex.getValues()){
            if(v.isDate)skipDays.add(day(v));else excluded.add(ms(v,zoneFor(ex,z)));
          }
          function add(v,vzone=z,until=Infinity,span=durationMs){
            if(++steps>250000)throw Error('Iteration limit');
            const local=wallMs(v);
            if(local>Math.min(to,until)+DAY*2)return false;
            if(local+span+DAY*2<from)return true;
            const start=ms(v,vzone);
            if(start>until)return false;
            if(excluded.has(start)||skipDays.has(day(v))||(c===master&&replacements.has(start)))return true;
            const out={start,end:start+(span||60000),title,allDay,color:tone};
            if(allDay){
              out.dayStart=day(v);out.dayEnd=time.shift(out.dayStart,dayCount);
              out.end=time.instant(out.dayEnd,0,0,zone);
            }
            if(start>=to||out.end<=from)return true;
            const id=JSON.stringify([typeof uid==='string'?uid:[index,title],start,out.end]);
            if(!seen.has(id)){
              if(events.length>=16000)throw Error('Result limit');
              seen.add(id);events.push(out);
            }
            return true;
          }
          add(startDate);
          for(const r of c.getAllProperties('rdate'))for(const v of r.getValues()){
            const rz=allDay?zone:zoneFor(r,z);
            if(v.start)add(v.start,rz,Infinity,v.end?ms(v.end,rz)-ms(v.start,rz):v.duration.toSeconds()*1000);
            else add(v,rz);
          }
          for(const prop of c.getAllProperties('rrule')){
            const rule=prop.getFirstValue().clone();
            let until=Infinity;
            if(rule.until){
              until=rule.until.isDate?time.instant(time.shift(day(rule.until),1),0,0,z)-1:ms(rule.until,z);
              rule.until=null;
              if(until+durationMs+2*DAY<from)continue;
            }
            const it=rule.iterator(startDate);
            for(let v;(v=it.next());)if(!add(v,z,until))break;
          }
        }
      }
    }
  }
  return events;
}
try{parentPort.postMessage({status:'ready',events:read(workerData)})}
catch{parentPort.postMessage({status:'error',events:[]})}
