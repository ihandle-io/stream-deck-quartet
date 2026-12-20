'use strict';
// Synthetic calendars in a disposable Roaming folder. No app, COM or network.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {test}=require('node:test');
const plugin='../plugins/com.danieltostes.meridian.sdPlugin/';
const time=require(plugin+'cal-time.cjs'),source=require(plugin+'win-calendar.cjs'),com=require(plugin+'win-cal-outlook.cjs');
const ics=(...items)=>['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Meridian//Test//EN',...items,'END:VCALENDAR',''].join('\r\n');
const event=(uid,...props)=>['BEGIN:VEVENT','UID:'+uid,...props,'END:VEVENT'].join('\r\n');
const ms=Date.parse,day=86400000;
const filter={from:ms('2026-03-01T00:00Z'),to:ms('2026-05-01T00:00Z'),zone:'Europe/Berlin'};
test('Meridian on Windows, local ICS and simulated Outlook',async context=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meridian-ics-'));
  const root=path.join(dir,'Meridian','calendar'),old=process.env.APPDATA;
  const file=(name,text)=>fs.writeFileSync(path.join(root,name),text);
  const oldList=com.list;
  let calls=0;
  context.after(()=>{
    com.list=oldList;
    if(old===undefined)delete process.env.APPDATA;else process.env.APPDATA=old;
    fs.rmSync(dir,{recursive:true,force:true});
  });
  process.env.APPDATA=dir;
  com.list=async (from,to)=>{
    calls++;assert.equal(from,filter.from);assert.equal(to,filter.to);
    return {status:'ready',events:[
      {start:ms('2026-04-04T10:00Z'),end:ms('2026-04-04T11:00Z'),title:'COM test',allDay:false},
      {start:ms('2026-03-31T23:00Z'),end:ms('2026-04-01T23:00Z'),title:'Holiday',allDay:true,dayStart:'2026-04-01',dayEnd:'2026-04-02'},
      {start:from-1000,end:from,title:'Outside',allDay:false}
    ]};
  };
  assert.deepEqual(await source(filter),{status:'ask',events:[]});
  assert.equal(fs.existsSync(root),false);
  assert.equal((await source({...filter,request:true})).status,'ask');
  assert.equal(fs.existsSync(root),true);
  assert.equal((await source({...filter,zone:'not/a-zone'})).status,'error');
  assert.equal((await source({...filter,to:filter.from})).status,'error');
  assert.equal((await source({...filter,to:filter.from+401*day})).status,'error');
  file('outlook.txt','disabled');
  file('url.txt','https://invalid.example/file.ics');
  file('demo.zip','not a calendar');
  assert.equal((await source(filter)).status,'ask');assert.equal(calls,0);
  const first=ics('X-APPLE-CALENDAR-COLOR:#A0BBCCFF',
    event('weekly','DTSTART;TZID=Europe/Berlin:20260315T090000','DTEND;TZID=Europe/Berlin:20260315T100000',
      'SUMMARY:Check\\, in','RRULE:FREQ=WEEKLY;COUNT=6','EXDATE;TZID=Europe/Berlin:20260322T090000',
      'RDATE;TZID=Europe/Berlin:20260427T090000'),
    event('weekly','RECURRENCE-ID;TZID=Europe/Berlin:20260405T090000','DTSTART;TZID=Europe/Berlin:20260406T143000',
      'DURATION:PT45M','SUMMARY:Rescheduled'),
    event('weekly','RECURRENCE-ID:20260412T070000Z','STATUS:CANCELLED'),
    event('private','DTSTART:20260310T130000Z','DURATION:PT15M','SUMMARY:Hidden','CLASS:PRIVATE',
      'ATTACH;VALUE=URI:https://invalid.example/no-fetch','URL:file:///no-read'),
    event('everyday','DTSTART;VALUE=DATE:20260328','DTEND;VALUE=DATE:20260331','SUMMARY:Floating'),
    event('after','DTSTART:20260501T000000Z','SUMMARY:Outside'),
    event('before','DTSTART:20260228T210000Z','DTEND:20260301T000000Z','SUMMARY:Outside'),
    event('cancel','DTSTART:20260315T170000Z','STATUS:CANCELLED','SUMMARY:Canceled'));
  file('1.ICS','\uFEFF'+first);
  file('2.ics',ics('X-WR-TIMEZONE:America/New_York',
    event('fold','DTSTART:20260310T110000','DURATION:PT30M','SUMMARY:This line\r\n  was folded'),
    event('other','DTSTART;TZID=Eastern Standard Time:20260301T090000','DURATION:PT1H',
      'RRULE:FREQ=WEEKLY;UNTIL=20260315T130000Z','SUMMARY:East'),
    event('long','DTSTART:20250101T000000Z','DTEND:20270101T000000Z','SUMMARY:Long'),
    event('month','DTSTART;VALUE=DATE:20260302','RRULE:FREQ=MONTHLY;COUNT=2;BYDAY=1MO','SUMMARY:Monday'),
    event('gap','DTSTART;TZID=Europe/Berlin:20260329T023000','SUMMARY:Gap'),
    event('original','DTSTART:20260605T100000Z','RRULE:FREQ=WEEKLY;COUNT=5','SUMMARY:Original'),
    event('original','RECURRENCE-ID:20260605T100000Z','DTSTART:20260408T170000Z','DURATION:PT1H','SUMMARY:Earlier')));
  file('3.ics',first);
  file('4.ics',ics('BEGIN:VTIMEZONE','TZID:Custom/Test','BEGIN:STANDARD',
    'DTSTART:19700101T000000','TZOFFSETFROM:+0530','TZOFFSETTO:+0530',
    'END:STANDARD','END:VTIMEZONE',
    event('custom','DTSTART;TZID=Custom/Test:20260310T093000','DURATION:PT15S','SUMMARY:Custom zone')));
  const {status,events}=await source(filter);
  assert.equal(status,'ready');assert.equal(calls,0);
  const get=title=>events.filter(e=>e.title===title);
  assert.deepEqual(get('Check, in').map(e=>e.start),['2026-03-15T08:00Z','2026-03-29T07:00Z','2026-04-19T07:00Z','2026-04-27T07:00Z'].map(ms));
  assert.equal(get('Check, in')[0].color,'#A0BBCC');
  assert.equal(get('Rescheduled')[0].start,ms('2026-04-06T12:30Z'));
  assert.equal(get('Rescheduled')[0].end,ms('2026-04-06T13:15Z'));
  assert.equal(get('Busy').length,1);assert.equal(get('Hidden').length,0);
  assert.equal(get('Outside').length+get('Canceled').length,0);
  assert.equal(get('This line was folded')[0].start,ms('2026-03-10T15:00Z'));
  assert.deepEqual(get('East').map(e=>e.start),['2026-03-01T14:00Z','2026-03-08T13:00Z','2026-03-15T13:00Z'].map(ms));
  assert.deepEqual(get('Monday').map(e=>e.dayStart),['2026-03-02','2026-04-06']);
  assert.equal(get('Long').length,1);assert.equal(get('Earlier').length,1);
  assert.equal(get('Gap')[0].start,ms('2026-03-29T01:30Z'));
  assert.equal(get('Custom zone')[0].start,ms('2026-03-10T04:00Z'));
  assert.equal(get('Custom zone')[0].end,ms('2026-03-10T04:00:15Z'));
  assert.deepEqual(get('Floating').map(e=>[e.dayStart,e.dayEnd,e.end-e.start]),[['2026-03-28','2026-03-31',71*3600000]]);
  for(const zone of ['America/Sao_Paulo','America/New_York']){
    const z=await source({...filter,zone}),f=z.events.filter(e=>e.title==='Floating');
    assert.deepEqual([...time.group(f,'2026-03-25','2026-04-04',zone).keys()],['2026-03-28','2026-03-29','2026-03-30']);
    assert.equal(z.events.find(e=>e.title==='Rescheduled').start,get('Rescheduled')[0].start);
  }
  file('outlook.txt','enabled\r\n');
  const mixed=await source(filter);
  assert.equal(mixed.events.length,events.length+2);assert.equal(calls,1);
  assert.ok(mixed.events.some(e=>e.title==='Holiday'&&e.dayStart==='2026-04-01'));
  assert.ok(!mixed.events.some(e=>e.title==='Outside'));
  com.list=async()=>({status:'denied',events:[]});
  assert.equal((await source(filter)).status,'denied');
  file('outlook.txt','disabled');
  file('error.ics','not an ICS');
  assert.deepEqual(await source(filter),{status:'error',events:[]});
  file('error.ics',ics());
  assert.equal((await source(filter)).status,'ready');
  assert.equal(await source.open('unexpected'),false);
});
test('Windows launch and COM bridge use static commands and structured arguments',async()=>{
  // Run the two modules with a fake Windows process, no native child access.
  const vm=require('node:vm');
  const calls=[],windows={platform:'win32',env:{SystemRoot:'C:\\Windows'}};
  const execute=(file,bindings)=>{
    const context={module:{exports:{}},process:windows,require:id=>{
      if(!Object.hasOwn(bindings,id))throw Error('Unexpected dependency '+id);
      return bindings[id];
    }};
    vm.runInNewContext(fs.readFileSync(require.resolve(plugin+file),'utf8'),context);
    return context.module.exports;
  };
  let reply='ok';
  const bridge=execute('win-cal-outlook.cjs',{
    'node:path':path.win32,
    'node:child_process':{execFile(exe,args,opts,done){
      calls.push({exe,args,opts});
      done(null,reply);
    }}
  });
  const dir="C:\\Users\\Test User's (work) & personal\\calendar";
  for(const action of ['app','link','privacy']){
    assert.equal(await bridge.open(action,dir),true);
    const {exe,args,opts}=calls.at(-1);
    assert.ok(exe.endsWith('powershell.exe'));
    assert.equal(opts.windowsHide,true);assert.ok(!opts.shell);
    assert.equal(opts.env.MERIDIAN_ACTION,action);assert.equal(opts.env.MERIDIAN_CALDIR,dir);
    assert.ok(!args.join(' ').includes(dir));
  }
  reply=JSON.stringify({status:'ready',events:[]});
  assert.equal((await bridge.list(filter.from,filter.to)).status,'ready');
  const {args,opts}=calls.at(-1);
  assert.equal(opts.env.MERIDIAN_FROM,String(filter.from));
  assert.equal(opts.env.MERIDIAN_TO,String(filter.to));
  assert.match(args.at(-1),/GetActiveObject/);
  assert.doesNotMatch(args.at(-1),/CreateObject|New-Object|Start-Process|\.Save\(|\.Delete\(/);
  reply='Failure';assert.equal((await bridge.list(filter.from,filter.to)).status,'error');
  reply='{"status":"denied","events":[]}';assert.equal((await bridge.list(filter.from,filter.to)).status,'denied');
});
