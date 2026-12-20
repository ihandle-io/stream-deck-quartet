'use strict';
if(process.platform!=='darwin'){console.log('Mac fixture skipped on this host');process.exit(0)}
// Node 24, offline. Only the disposable module copies below are run. The real
// EventKit helper, calendar source, audio integrations and feeds are never loaded.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {WebSocketServer}=require('ws'),{spawn}=require('node:child_process');
const {once}=require('node:events'),{setTimeout:sleep}=require('node:timers/promises');
const src=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const letters=new Map(Object.entries(require(path.join(src,'glyphs.json'))).map(([k,[,d]])=>[d,k]));
const files=['settings.cjs','mac-desktop.cjs','plugin.js','faces.cjs','art.cjs','glyphs.json','chart.cjs','ranges.cjs','chart-mode.cjs',
  'system-history.cjs','system-chart.cjs','signal-colors.cjs','market-strip.cjs','cal-time.cjs','calendar.cjs','cal-view.cjs'];
const device='testDevice', prefix='com.danieltostes.meridian.', uuid='calendar-offline-test';
const audio=['mic','output','mix','slack','chrome'],dials=[...audio,'dial'];
const city={
  date:['Berlin','Europe/Berlin',19],berlin:['Berlin','Europe/Berlin',19],
  spcity:['SãoPaulo','America/Sao_Paulo',15],nyc:['NewYork','America/New_York',13]
};
const home=[
  ...'cpu ram gpu cputemp gputemp fps down up mac'.split(' '),
  ...'eur usd eurusd btc ibov dow stoxx gold ant'.split(' '),
  ...Object.keys(city),...'outside rain range uv air'.split(' '),
  ...'code call notes focus recap usage model effort speed'.split(' '),...dials
];
const levels={mic:'Mic|50%',output:'Output|50%',mix:'Allaudio|50%',slack:'Slack|50%',chrome:'Chrome|50%'};
const clocks={berlin:'Berlin|19:15',spcity:'SãoPaulo|15:15',nyc:'NewYork|13:15',date:'FRI|18|DEC'};
const homeText={...clocks,...levels,dial:'Timer|25min',eur:'EUR/BRL|6,05|+0,23%'};

function read(uri){
  assert.match(uri,/^data:image\/svg\+xml;base64,/);
  const svg=Buffer.from(uri.split(',')[1],'base64').toString('utf8');
  assert.ok(svg.startsWith('<svg ')&&!/undefined|NaN|Infinity/.test(svg),'invalid SVG');
  return [...svg.matchAll(/<g fill="[^"]+"(?: transform="[^"]+")?>(.*?)<\/g>/gs)]
    .map(g=>[...g[1].matchAll(/<path transform="[^"]+" d="([^"]+)"/g)].map(p=>letters.get(p[1])).join(''))
    .filter(Boolean).join('|').normalize('NFC');
}

function fixtures(dir){
  const settings=path.join(dir,'Library','Application Support','Meridian');
  fs.mkdirSync(settings,{recursive:true});
  fs.writeFileSync(path.join(settings,'settings.json'),JSON.stringify({showEventTitles:true}));
  for(const name of files)fs.copyFileSync(path.join(src,name),path.join(dir,name));
  const stub=(name,body)=>fs.writeFileSync(path.join(dir,name+'.cjs'),body);
  stub('guard',String.raw`
    const deny=()=>{console.error("Disallowed external action");process.exit(81)};
    const cp=require('node:child_process');
    for(const k of ['exec','execSync','spawn','spawnSync','execFile','execFileSync','fork'])cp[k]=deny;
    global.fetch=deny;
    for(const mod of ['node:http','node:https'])require(mod).get=require(mod).request=deny;
    const WS=global.WebSocket;
    global.WebSocket=class extends WS{
      constructor(url,...args){
        if(String(url)!=='ws://127.0.0.1:'+process.argv[process.argv.indexOf('-port')+1])deny();
        super(url,...args);
      }
    };
    const Real=global.Date, start=Real.now(), fixed=Real.parse("2026-12-18T18:15:10Z");
    global.Date=class extends Real{
      constructor(...args){if(args.length)super(...args);else super(fixed+Real.now()-start)}
      static now(){return fixed+Real.now()-start}
    };
  `);
  stub('clock-mode',String.raw`
    module.exports=()=>({
      owns:()=>false,interact:()=>false,panel:()=>undefined,shutdown(){},
      open(){throw Error('short city press not expected')}
    });
  `);
  stub('assistant',"module.exports=()=>({ids:new Set(),tick(){},press(){throw Error('Unexpected assistant action')}})");
  stub('feeds',String.raw`
    const fs=require('node:fs');
    exports.getMarkets=async()=>{
      fs.appendFileSync('markets.log','H');
      return Object.fromEntries('eur usd eurusd btc ibov dow stoxx gold ant'.split(' ')
        .map(id=>[id,{price:6.049,change:.23,week:-1.9,time:Date.now()-60000}]));
    };
    exports.getWeather=async()=>[0,1].map(()=>({temp:6,lo:2,hi:8,rain:30,aqi:32,uv:1,code:0}));
  `);
  stub('intraday',"exports.getSeries=async()=>{require('node:fs').appendFileSync('markets.log','Q');throw Error('unexpected quotes')}");
  stub('news',"exports.getNews=async()=>{require('node:fs').appendFileSync('markets.log','N');return []}");
  for(const name of ['wave','volume'])stub(name,String.raw`
    module.exports=onState=>{
      const ids=__filename.endsWith('wave.cjs')?['mix','slack','chrome']:['mic','output'];
      const fail=(id)=>require('node:fs').appendFileSync('audio.log',id+'\n');
      return {start(){ids.forEach(id=>onState(id,{available:true,level:50,muted:false}))},
              stop(){},rotate:fail,toggle:fail};
    };
  `);
  stub('cal-source',String.raw`
    const fs=require('node:fs');
    const event=(start,end,title,color)=>({
      start:Date.parse('2026-12-'+start+'Z'),end:Date.parse('2026-12-'+end+'Z'),title,color,allDay:false
    });
    const data=[
      event('18T18:00','18T18:45','Berlin standup','#CC4455'),
      event('18T18:15','18T19:10','Design review','#4D9CFF'),
      event('18T22:30','19T00:15','Overnight handoff','#49BC82'),
      event('31T08:00','31T08:25','Last day','#F5924A')
    ];
    let status='ask';
    module.exports=async({from,to,zone,request})=>{
      if(request)status=process.env.FAKE_CAL_DENIED==='1'?'denied':'ready';
      const events=status==='ready'?data.filter(e=>e.start<to&&e.end>from):[];
      fs.appendFileSync('source.log',JSON.stringify({from,to,zone,request:!!request,status,n:events.length})+'\n');
      await new Promise(resolve=>setTimeout(resolve,12));
      return {status,events};
    };
  `);
}

async function main(denied=false){
  const dir=fs.mkdtempSync(path.join(__dirname,'offline-test-'));
  const server=new WebSocketServer({host:'127.0.0.1',port:0});
  let proc,ws,abort;
  try{
    fixtures(dir);
    const log=name=>fs.existsSync(path.join(dir,name))?fs.readFileSync(path.join(dir,name),'utf8'):'';
    const queries=()=>log('source.log').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
    const status=()=>log('Library/Logs/Meridian/status.log');
    const conn=once(server,'connection');
    await once(server,'listening');
    proc=spawn(process.execPath,['--permission','--allow-fs-read='+dir,'--allow-fs-write='+dir,
      '-r','./guard.cjs','plugin.js','-port',String(server.address().port),'-pluginUUID',uuid,'-registerEvent','registerPlugin'],
      {cwd:dir,env:{HOME:dir,TMPDIR:dir,TZ:'Europe/Berlin',FAKE_CAL_DENIED:denied?'1':'0'},stdio:['ignore','inherit','inherit']});
    abort=setTimeout(()=>proc.kill(),40000); abort.unref();
    [ws]=await Promise.race([conn,once(proc,'exit').then(([code])=>{throw Error('Plugin exited at startup: '+code)})]);
    const frames={},images={},errors=[],switches=[],instances=new Map();
    let registered=false;
    for(const [i,id] of home.entries())instances.set(id,{action:id,column:i<36?i%9:i-36,row:i<36?Math.floor(i/9):0,encoder:i>=36});
    ws.on('message',raw=>{
      try{
        const {event,uuid:token,context,payload,device:target}=JSON.parse(raw);
        if(event==='registerPlugin'){assert.equal(token,uuid);registered=true;return}
        if(event==='switchToProfile'){
          assert.equal(target,device);assert.equal(context,uuid);switches.push(payload);return;
        }
        const ctrl=instances.get(context);
        assert.ok(ctrl,'Unexpected message '+event+' '+context);
        assert.equal(event,ctrl.encoder?'setFeedback':'setImage','Unexpected SDK event '+event+' on '+context);
        const uri=ctrl.encoder?payload.panel:payload.image;
        frames[context]=read(uri);images[context]=uri;
      }catch(e){errors.push(e)}
    });
    function send(event,context,payload={}){
      const {action,row,column,encoder}=instances.get(context);
      ws.send(JSON.stringify({event,context,device,action:prefix+action,
        payload:{controller:encoder?'Encoder':'Keypad',coordinates:{row,column},settings:{},...payload}}));
    }
    const tap=id=>{send('keyDown',id);send('keyUp',id)};
    const hold=async id=>{send('keyDown',id);await sleep(720);send('keyUp',id)};
    const push=id=>{send('dialDown',id);send('dialUp',id)};
    const turn=(id,ticks)=>send('dialRotate',id,{ticks,pressed:false});
    function healthy(){
      assert.ifError(errors[0]);
      assert.equal(log('audio.log'),'','Calendar controls changed audio');
      if(proc.exitCode!==null||proc.signalCode)throw Error('Plugin exited during test');
    }
    async function until(fn,label){
      const end=Date.now()+3200;
      do{
        healthy();
        if(registered&&fn())return;
        await sleep(12);
      }while(Date.now()<end);
      console.error('Last labels',frames,'switches',switches,'queries',queries().slice(-3),status().slice(-600));
      throw Error('Timed out waiting for '+label);
    }
    function disappear(ids){
      for(const id of ids){send('willDisappear',id);delete frames[id];delete images[id]}
    }
    async function expectSwitch(expected){
      await until(()=>switches.length>0,'profile switch '+JSON.stringify(expected));
      assert.deepEqual(switches.splice(0),[expected]);
    }
    async function showHome(){
      for(const id of home)send('willAppear',id);
      await until(()=>home.every(id=>images[id])&&Object.entries(homeText).every(([k,v])=>frames[k]===v),'Home controls, clocks and prices');
    }
    await showHome();
    assert.deepEqual(queries(),[],'Home alone requested calendar data');
    const homeAudio=audio.map(ch=>images[ch]);
    for(const [id,[cityName,zone,hour]] of Object.entries(denied?{date:city.date}:city)){
      const keys=Array.from({length:36},(_,k)=>id+'-key-'+k);
      const knobs=Array.from({length:6},(_,k)=>id+'-dial-'+k);
      const chart=[...keys,...knobs];
      const slot=i=>keys[Math.floor(i/8)*9+i%8];
      keys.forEach((ctx,k)=>instances.set(ctx,{action:'chart',column:k%9,row:Math.floor(k/9),encoder:false}));
      knobs.forEach((ctx,k)=>instances.set(ctx,{action:audio[k]||'scrub',column:k,row:0,encoder:true}));
      const label=k=>frames[knobs[k]]||'';
      const has=(k,re)=>re.test(label(k));
      const zoomIs=z=>label(1).toLowerCase().split('|').includes(z.replaceAll(' ','').toLowerCase());
      const atDate=(day,month)=>has(2,new RegExp('(?:^|[^0-9])0?'+day+'[./-]?'+month,'i'));
      const atHour=h=>has(3,new RegExp('(?:^|[^0-9])0?'+h+':(?:00|15)'));
      const when=async(z,fn=()=>true)=>until(()=>zoomIs(z)&&fn(),id+' • '+z+' and selected interval');
      const zoom=async(ticks,z)=>{turn(knobs[1],ticks);await when(z)};
      const step=async(z,fn)=>{turn(knobs[5],1);await when(z,fn)};
      const today=async z=>{push(knobs[5]);await when(z,()=>atDate(18,'Dec')&&atHour(hour))};
      const requests=log('markets.log');
      if(id==='date')tap(id);else await hold(id);
      await expectSwitch({profile:'profiles/meridian-day',page:0});
      disappear(home);
      for(const ctx of chart)send('willAppear',ctx);
      const link=keys[2*9+8];
      await until(()=>chart.every(ctx=>images[ctx])&&label(0).includes(cityName)&&
        !knobs.some((k,i)=>i<5&&frames[k]===levels[audio[i]])&&/back/i.test(frames[keys[35]]),
        id+' • all 36 tiles, six calendar panels, city and Back');
      if(id==='date'){
        await until(()=>frames[link]==='Linkevents','Link events on 8,2 before any permission prompt');
        assert.equal(queries().some(q=>q.request),false,'Permission requested before explicit Link events tap');
        assert.ok(!chart.some(k=>/standup|review|handoff/i.test(frames[k])),'Private event visible before opt-in');
        tap(link);
      }
      await until(()=>queries().some(q=>q.zone===zone&&(denied?q.status==='denied':q.n>=3))&&
        frames[link]===(denied?'Noaccess':'Calendar'),id+' • explicit permissions and event status');
      assert.equal(queries().filter(q=>q.request).length,1,'One request only, triggered by Link events');
      await when('Month',()=>atDate(18,'Dec')&&atHour(hour));
      assert.equal(new Set(knobs.map(k=>images[k])).size,6,'Dial panels must differ');
      for(let day=1;day<=31;day++){
        const key=slot(day-1);
        assert.match(frames[key],new RegExp('(?:^|[^0-9])0?'+day+'(?:[^0-9]|$)'),id+' day '+day+' in '+key);
      }
      if(denied){
        await until(()=>chart.some(k=>/denied|allow|private|access|permission|blocked|unavailable|settings|disabled|off|locked/i.test(frames[k])),
          'calendar permission fallback');
        await zoom(1,'Day');
        assert.doesNotMatch(chart.map(k=>frames[k]).join(''),/standup|review|handoff/i);
      }else{
        if(id==='date'){
          turn(knobs[0],1);
          await when('Month',()=>label(0).includes('SãoPaulo')&&atHour(15)&&atDate(18,'Dec'));
          turn(knobs[0],1);
          await when('Month',()=>label(0).includes('NewYork')&&atHour(13));
          push(knobs[0]);await when('Month',()=>label(0).includes('Berlin')&&atHour(19));
          turn(knobs[2],1);await when('Month',()=>atDate(19,'Dec'));
          turn(knobs[3],6);await when('Month',()=>atDate(20,'Dec')&&atHour(1));
          await today('Month');
          await step('Month',()=>atDate(18,'Jan'));
          await today('Month');
          await zoom(-1,'3 months');
          await step('3 months',()=>atDate(18,'Mar'));
          await today('3 months');
          await zoom(-1,'Year');
          const before=chart.map(k=>frames[k]).join('|');
          await step('Year',()=>[...knobs,...keys].some(k=>/2027/.test(frames[k]))&&
            before!==chart.map(k=>frames[k]).join('|'));
          push(knobs[5]);await when('Year',()=>[...knobs,...keys].some(k=>/2026/.test(frames[k])));
          await zoom(1,'3 months');
          await zoom(1,'Month');
          await zoom(1,'Day');
          await step('Day',()=>atDate(19,'Dec'));
          await until(()=>/Overnight/i.test(frames[slot(0)]),'Overnight event carried into next day');
          await today('Day');
          await zoom(1,'Hour');
          await step('Hour',()=>atHour(hour+1));
          await today('Hour');
          await zoom(-1,'Day');
          await zoom(-1,'Month');
          console.log('PASS five zoom levels, interval stepping and today');
        }
        if(id==='berlin'){
          tap(slot(30));await when('Day',()=>atDate(31,'Dec'));
          tap(slot(9));await when('Hour',()=>atHour(9)&&atDate(31,'Dec'));
          await today('Hour');
          await zoom(-1,'Day');await zoom(-1,'Month');
        }
        tap(slot(17));await when('Day',()=>atDate(18,'Dec'));
        tap(slot(hour));await when('Hour',()=>atHour(hour)&&atDate(18,'Dec'));
        const rowText=r=>Array.from({length:7},(_,i)=>frames[slot(8*r+i+1)]).join('').replaceAll('|','');
        await until(()=>/Berlinstandup/i.test(rowText(1))&&/Designreview/i.test(rowText(2))&&
          /2busy/i.test(frames[slot(3)]),id+' • two concurrent events in selected local hour');
        assert.match(frames[slot(0)],new RegExp('^'+hour+':00$'),'Selected hour in local time');
        assert.match(frames[slot(2)],new RegExp('^'+hour+':15$'),'Second fifteen-minute interval');
        assert.match(frames[slot(1)],/1busy/i,'One event before overlap');
        if(id==='date'){
          turn(knobs[4],1);
          await until(()=>has(4,/Designreview/i),'Select concurrent event using event dial');
          push(knobs[4]);
          await until(()=>/close/i.test(frames[slot(24)])&&/Designreview/i.test(rowText(1)),
            'Expand selected event with dial push');
          tap(slot(24));
          await until(()=>/Berlinstandup/i.test(rowText(1))&&/Designreview/i.test(rowText(2)),'Close event details');
        }
      }
      tap(keys[35]);await expectSwitch({});
      assert.equal(log('markets.log'),requests,'Calendar requested market data');
      disappear(chart);
      await showHome();
      assert.deepEqual(audio.map(ch=>images[ch]),homeAudio,'Audio panels failed to restore');
      assert.ok(chart.every(k=>!images[k]),'Retired calendar contexts rendered after exit');
      console.log('PASS',denied?'permission denied':id,cityName,zone,hour+':00','• 42 frames, dates, local hour, Back, Home');
    }
    await sleep(100);
    healthy();
    assert.ok(queries().every(q=>Number.isFinite(q.from)&&q.to>q.from&&q.to-q.from<=400*86400000),'Invalid calendar range');
    assert.equal(queries().filter(q=>q.request).length,1,'No repeated permissions request');
    assert.match(log('markets.log'),/^H+$/,'Unexpected chart quotes or news');
    assert.deepEqual(switches,[]);
    assert.doesNotMatch(status(),/Event error/);
    console.log('PASS calendar isolation, zero audio writes, no external launches, no chart data');
  }finally{
    clearTimeout(abort);
    ws?.terminate();server.close();
    if(proc&&proc.exitCode===null&&!proc.signalCode){proc.kill();await once(proc,'exit')}
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().then(()=>main(true)).catch(e=>{console.error(e);process.exitCode=1});
