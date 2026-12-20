'use strict';
const assert=require('node:assert/strict');
const t=require('../plugins/com.danieltostes.meridian.sdPlugin/cal-time.cjs');
const B='Europe/Berlin',S='America/Sao_Paulo',N='America/New_York';
const ms=Date.parse,day=86400000;
const eq=assert.deepStrictEqual;
eq(Object.keys(t).sort(),'days group instant monday month shift today wall weekday'.split(' '));
for(const [d,n,u,v] of [
 ['2024-02-29',1,'year','2025-02-28'],['2024-02-29',-4,'year','2020-02-29'],
 ['2026-03-31',-1,'month','2026-02-28'],['2024-01-31',1,'month','2024-02-29'],
 ['2024-01-31',-13,'month','2022-12-31'],['2026-12-31',1,'day','2027-01-01'],
 ['2026-12-31',2,'month','2027-02-28'],['2024-03-01',-1,'day','2024-02-29']
])eq(t.shift(d,n,u),v);
eq(t.weekday('2026-12-18'),4);
eq(t.monday('2026-01-01'),'2025-12-29');
eq(t.monday('2026-12-21'),'2026-12-21');
eq(t.month('2024-02-29'),'2024-02-01');
eq(t.days('2000-02-12'),29);eq(t.days('2100-02-01'),28);
eq(t.days('2026-12-31'),31);eq(t.days('2026-04-30'),30);
assert.throws(()=>t.days('2024-02-31'));
assert.throws(()=>t.shift('2024-02-29',1,'week'));
for(const [z,d,h,m,utc] of [
 [B,'2026-03-29',2,45,'2026-03-29T01:45Z'],[B,'2026-10-25',2,15,'2026-10-25T00:15Z'],
 [N,'2026-03-08',2,10,'2026-03-08T07:10Z'],[N,'2026-11-01',1,59,'2026-11-01T05:59Z'],
 [S,'2018-11-04',0,35,'2018-11-04T03:35Z'],[S,'2019-02-16',23,30,'2019-02-17T01:30Z'],
 [S,'2026-12-31',23,59,'2027-01-01T02:59Z'],[B,'2026-12-31',24,0,'2026-12-31T23:00Z']
])eq(t.instant(d,h,m,z),ms(utc));
eq(t.wall(ms('2026-03-29T01:45Z'),B),{day:'2026-03-29',hour:3,minute:45});
eq(t.wall(ms('2026-11-01T06:30Z'),N),{day:'2026-11-01',hour:1,minute:30});
for(const [z,d,duration] of [[N,'2026-03-08',23],[N,'2026-11-01',25],[B,'2026-03-29',23],[B,'2026-10-25',25],[S,'2018-11-04',23],[S,'2019-02-16',25],[S,'2026-11-01',24]]){
 const start=t.instant(d,0,0,z),next=t.instant(t.shift(d,1),0,0,z);
 eq(next-start,duration*3600000);
 eq(t.today(start-1,z),t.shift(d,-1));eq(t.today(start,z),d);
 const seen=new Set();
 for(let x=start;x<next;x+=60000){
  const w=t.wall(x,z),minutes=w.hour*60+w.minute;
  eq(w.day,d);
  if(!seen.has(minutes))eq(t.instant(d,w.hour,w.minute,z),x);
  seen.add(minutes);
 }
 eq(seen.size,60*Math.min(duration,24));
}
const event=(title,a,b,extra={})=>({title,color:'#333399',allDay:false,start:ms(a),end:ms(b),...extra});
const all=event('floating','2026-12-17T23:00Z','2026-12-19T23:00Z',{allDay:true,dayStart:'2026-12-18',dayEnd:'2026-12-20'});
for(const z of [B,N,S]){
 const m=t.group([all],'2026-12-15','2026-12-24',z);
 eq([...m.keys()],['2026-12-18','2026-12-19']);
 eq(m.get('2026-12-19'),[{title:'floating',color:'#333399',allDay:true,start:all.start,end:all.end,lo:0,hi:1440}]);
}
const items=[
 event('skip end','2026-12-20T23:00Z','2026-12-21T02:00Z'),
 event('micro','2026-12-18T02:33:59.983Z','2026-12-18T02:34:00.001Z'),
 event('normal','2026-12-18T02:30Z','2026-12-18T02:45Z'),
 event('overnight','2026-12-18T22:30Z','2026-12-18T23:25Z'),
 event('skip start','2026-12-17T18:00Z','2026-12-17T23:00Z'),
 event('zero','2026-12-18T22:30Z','2026-12-18T22:30Z'),
 event('long','2026-06-02T00:00Z','2026-12-19T23:00Z'),
 event('edge','2026-12-20T22:30Z','2029-01-01T00:00Z'),all
];
const keep=JSON.stringify(items),result=t.group(items,'2026-12-18','2026-12-21',B);
eq(JSON.stringify(items),keep);
eq([...result.keys()],['2026-12-18','2026-12-19','2026-12-20']);
const triples=arr=>arr.map(x=>[x.title,x.lo,x.hi]);
eq(triples(result.get('2026-12-18')),[['floating',0,1440],['long',0,1440],['normal',210,225],['micro',213,215],['overnight',1410,1440]]);
eq(triples(result.get('2026-12-19')),[['floating',0,1440],['long',0,1440],['overnight',0,25]]);
eq(triples(result.get('2026-12-20')),[['edge',1410,1440]]);
eq(t.group(items,'2026-12-18','2026-12-18',B).size,0);
for(const [zone,d,a,b,l,h] of [
 [B,'2026-10-25','2026-10-25T00:55Z','2026-10-25T01:05Z',120,180],
 [B,'2026-10-25','2026-10-25T01:05Z','2026-10-25T01:31Z',125,151],
 [B,'2026-03-29','2026-03-29T00:30Z','2026-03-29T01:30Z',90,210],
 [N,'2026-11-01','2026-11-01T05:45Z','2026-11-01T06:15Z',60,120],
 [N,'2026-11-01','2026-11-01T04:30Z','2026-11-01T06:05Z',30,120],
 [S,'2019-02-16','2019-02-17T01:59Z','2019-02-17T02:01Z',1380,1440],
 [S,'2018-11-04','2018-11-04T03:00Z','2018-11-04T03:30Z',60,90]
]){
 const r=t.group([event('fold',a,b)],d,t.shift(d,1),zone);
 eq(triples(r.get(d)),[['fold',l,h]]);
}
const sorted=t.group([event('second','2026-11-01T06:05Z','2026-11-01T06:09Z'),event('first','2026-11-01T05:45Z','2026-11-01T05:49Z')],'2026-11-01','2026-11-02',N);
eq(triples(sorted.get('2026-11-01')),[['first',105,109],['second',65,69]]);
console.log('PASS',process.env.TZ,'Gregorian date math, 7 transition-day minute sweeps, multi-day, floating, midnight and fold fixtures');
