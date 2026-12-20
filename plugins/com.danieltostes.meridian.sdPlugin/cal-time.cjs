'use strict';
// Gregorian civil dates are indexed on the UTC calendar. Only wall/instant
// translate between that calendar and a real instant in the observer's zone.
const MIN=60000,DAY=1440*MIN;
const formatters=new Map(),instants=new Map();
const key=t=>new Date(t).toISOString().slice(0,10);
function midnight(day){
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw RangeError('Expected YYYY-MM-DD');
  const t=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(t)||key(t)!==day)throw RangeError('Invalid calendar date');
  return t;
}
function parts(ms,zone){
  let fmt=formatters.get(zone);
  if(!fmt){
    fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
    formatters.set(zone,fmt);
  }
  const fields={};
  for(const {type,value} of fmt.formatToParts(ms))if(type!=='literal')fields[type]=value;
  const day=fields.year.padStart(4,'0')+'-'+fields.month+'-'+fields.day;
  const hour=+fields.hour,minute=+fields.minute;
  const offset=Date.parse(day+'T'+fields.hour+':'+fields.minute+':'+fields.second+'Z')-Math.floor(ms/1000)*1000;
  return {day,hour,minute,offset};
}
function wall(ms,zone){
  const {day,hour,minute}=parts(ms,zone);
  return {day,hour,minute};
}
function today(ms,zone){return parts(ms,zone).day}
function instant(day,hour,minute,zone){
  if(!Number.isInteger(hour)||!Number.isInteger(minute))throw RangeError('Expected integral wall time');
  const target=midnight(day)+(hour*60+minute)*MIN;
  const slot=zone+'/'+target;
  if(instants.has(slot))return instants.get(slot);
  // Probe both sides of any nearby transition. Before a spring gap, the
  // earlier offset advances the reading by the gap. In a fold, it selects
  // the earlier occurrence. For a unique time use the matching offset.
  const before=parts(target-DAY*1.5,zone).offset,after=parts(target+DAY*1.5,zone).offset;
  let t=target-before;
  if(before!==after&&parts(t,zone).offset!==before&&parts(target-after,zone).offset===after)t=target-after;
  if(instants.size>=4096)instants.clear();
  instants.set(slot,t);
  return t;
}
function days(day){
  const d=new Date(midnight(day));
  d.setUTCMonth(d.getUTCMonth()+1,0);
  return d.getUTCDate();
}
function shift(day,n,unit='day'){
  if(!Number.isInteger(n))throw RangeError('Expected integral date shift');
  const t=midnight(day);
  if(unit==='day')return key(t+n*DAY);
  if(unit!=='month'&&unit!=='year')throw RangeError('Expected day, month or year');
  const d=new Date(t),date=d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()+n*(unit==='month'?1:12),1);
  d.setUTCDate(Math.min(date,days(key(+d))));
  return key(+d);
}
function weekday(day){return (new Date(midnight(day)).getUTCDay()+6)%7}
function monday(day){return shift(day,-weekday(day))}
function month(day){return day.slice(0,7)+'-01'}
const mins=v=>v.hour*60+v.minute;
function range(start,end,begin,finish,zone){
  const a=Math.max(start,begin),b=Math.min(end,finish);
  const first=parts(a,zone),last=parts(b-1,zone);
  let lo=start<begin?0:mins(first),hi=end>=finish?1440:mins(last)+1;
  // A repeated hour may send the clock backwards inside an event. The
  // 24-hour grid has one lane for both copies. Return the smallest interval
  // containing both portions, while start/end retain the true instants.
  if(first.offset>last.offset){
    let l=a,r=b-1;
    while(r-l>1){
      const m=Math.floor((l+r)/2);
      if(parts(m,zone).offset===first.offset)l=m;else r=m;
    }
    lo=Math.min(lo,mins(parts(r,zone)));
    hi=Math.max(hi,mins(parts(l,zone))+1);
  }
  return {lo,hi};
}
function group(events,from,to,zone){
  const fromDay=midnight(from),toDay=midnight(to);
  const result=new Map();
  if(fromDay>=toDay)return result;
  const begin=instant(from,0,0,zone),finish=instant(to,0,0,zone);
  const bounds=new Map([[fromDay,begin],[toDay,finish]]);
  function boundary(t){
    if(!bounds.has(t))bounds.set(t,instant(key(t),0,0,zone));
    return bounds.get(t);
  }
  for(const e of events){
    if(!e)continue;
    const allDay=!!e.allDay;
    let {start,end}=e;
    let first,past;
    if(allDay&&e.dayStart&&e.dayEnd){
      // Floating dates are invariant when the selected city changes.
      try{first=midnight(e.dayStart);past=midnight(e.dayEnd)}catch{continue}
      if(first>=past||past<=fromDay||first>=toDay)continue;
      if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end){
        start=boundary(first);end=boundary(past);
      }
    }else{
      if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||end<=begin||start>=finish)continue;
      first=start<=begin?fromDay:midnight(today(start,zone));
      past=end>=finish?toDay:midnight(today(end-1,zone))+DAY;
    }
    for(let d=Math.max(first,fromDay),limit=Math.min(past,toDay);d<limit;d+=DAY){
      let lo=0,hi=1440;
      if(!allDay){
        const left=boundary(d),right=boundary(d+DAY);
        if(start>=right||end<=left||left>=right)continue;
        if(start>left||end<right)({lo,hi}=range(start,end,left,right,zone));
      }
      const date=key(d);
      if(!result.has(date))result.set(date,[]);
      result.get(date).push({title:e.title,color:e.color,allDay,start,end,lo,hi});
    }
  }
  for(const entries of result.values())entries.sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start-b.start||b.end-a.end);
  return new Map([...result].sort(([a],[b])=>a<b?-1:a>b?1:0));
}
module.exports={today,wall,instant,shift,weekday,days,monday,month,group};
