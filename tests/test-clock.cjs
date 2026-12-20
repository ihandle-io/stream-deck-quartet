'use strict';
if(process.platform!=='darwin'){console.log('Mac fixture skipped on this host');process.exit(0)}
// Node 24, offline. Only the disposable module copies below are run. The real
// EventKit helper, calendar source, audio integrations and feeds are never loaded.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {WebSocketServer}=require('ws'),{spawn}=require('node:child_process');
const {once}=require('node:events'),{setTimeout:sleep}=require('node:timers/promises');
const src=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const letters=new Map(Object.entries(require(path.join(src,'glyphs.json'))).map(([k,[,d]])=>[d,k]));
const stage=src;
const {inflateSync,crc32}=require('node:zlib');
const files=['settings.cjs','media-player.cjs','mac-desktop.cjs','signal-colors.cjs','system-history.cjs','system-chart.cjs','plugin.js','faces.cjs','art.cjs','glyphs.json','chart.cjs','ranges.cjs','chart-mode.cjs',
  'market-strip.cjs','cal-time.cjs','calendar.cjs','cal-view.cjs'];
const device='testDevice', prefix='com.danieltostes.meridian.', uuid='skyline-offline-test';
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

// Validate each PNG and compare decoded scanline data, not only compressed bytes.
function readPNG(uri){
  const b=Buffer.from(uri.split(',')[1],'base64');
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const chunks=[],types=[];
  let j=8;
  while(j<b.length){
    const len=b.readUInt32BE(j),type=b.toString('ascii',j+4,j+8);
    assert.equal(b.readUInt32BE(j+8+len),crc32(b.subarray(j+4,j+8+len)),type+' CRC');
    types.push(type);
    if(type==='IHDR'){
      assert.equal(b.readUInt32BE(j+8),120);assert.equal(b.readUInt32BE(j+12),120);
      assert.equal(b[j+16],8);assert.equal(b[j+17],2);
    }
    if(type==='IDAT')chunks.push(b.subarray(j+8,j+8+len));
    j+=len+12;
  }
  assert.equal(j,b.length);assert.equal(types[0],'IHDR');assert.equal(types.at(-1),'IEND');
  const pixels=inflateSync(Buffer.concat(chunks),{maxOutputLength:120*361});
  assert.equal(pixels.length,120*361);
  for(let y=0;y<120;y++){
    let i=y*361;
    assert.equal(pixels[i],1); // The staged encoder uses Sub on each row.
    for(let x=i+4;x<i+361;x++)pixels[x]+=pixels[x-3];
  }
  return 'PNG:'+crc32(pixels).toString(16);
}
function read(uri){
  if(uri.startsWith('data:image/png;base64,'))return readPNG(uri);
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
    global.fetch=async input=>{
      const u=new URL(input);
      if(u.origin!=='https://api.open-meteo.com'||u.pathname!=='/v1/forecast')deny();
      const latitude=Number(u.searchParams.get('latitude')),longitude=Number(u.searchParams.get('longitude'));
      const code=latitude===52.52?63:latitude<0?95:75;
      const t=Math.floor(Date.now()/3600000)*3600;
      const time=Array.from({length:97},(_,i)=>t+(i-48)*3600);
      return {ok:true,json:async()=>({latitude,longitude,current:{time:t+900,weather_code:code,temperature_2m:6},
        hourly:{time,weather_code:time.map(()=>45),temperature_2m:time.map(()=>4)}})};
    };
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
  for(const name of ['clock-media.cjs','clock-mode.cjs','clock-fx.cjs','clock-weather.cjs','clock-solar.cjs','clock-png.cjs','clock-scene.cjs','clock-0.bin','clock-1.bin','clock-2.bin']){
    fs.copyFileSync(path.join(stage,name),path.join(dir,name));
  }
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
      if(request)status='ready';
      const events=status==='ready'?data.filter(e=>e.start<to&&e.end>from):[];
      fs.appendFileSync('source.log',JSON.stringify({from,to,zone,request:!!request,status,n:events.length})+'\n');
      await new Promise(resolve=>setTimeout(resolve,12));
      return {status,events};
    };
  `);
}

async function main(){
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
      {cwd:dir,env:{HOME:dir,TMPDIR:dir,TZ:'Europe/Berlin'},stdio:['ignore','inherit','inherit']});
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
      assert.equal(log('audio.log'),'','Dial interaction changed audio');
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
    const cities=['berlin','spcity','nyc'];
    const offset={berlin:'+1',spcity:'-3',nyc:'-5'};
    const scenes=new Set();
    function screen(id){
      const keys=Array.from({length:36},(_,k)=>id+'-key-'+k);
      const knobs=Array.from({length:6},(_,k)=>id+'-dial-'+k);
      const page=[...keys,...knobs];
      keys.forEach((ctx,k)=>instances.set(ctx,{action:'chart',column:k%9,row:Math.floor(k/9),encoder:false}));
      knobs.forEach((ctx,k)=>instances.set(ctx,{action:audio[k]||'scrub',column:k,row:0,encoder:true}));
      const key=k=>frames[keys[k]]||'',dial=k=>frames[knobs[k]]||'';
      const time=()=>key(2)+key(3)+':'+key(5)+key(6);
      const png=()=>keys.slice(9).map(k=>frames[k]);
      const touch=k=>send('touchTap',knobs[k],{hold:false,tapPos:[100,50]});
      async function appear(){
        await expectSwitch({profile:'profiles/meridian-day',page:0});
        disappear(home);
        for(const ctx of page)send('willAppear',ctx);
        await until(()=>page.every(ctx=>images[ctx]),id+' • 42 controls on new profile');
      }
      async function leave(index){
        tap(keys[index]);await expectSwitch({});
        disappear(page);
        await showHome();
        assert.deepEqual(audio.map(ch=>images[ch]),homeAudio,'Audio panels failed to restore');
        assert.ok(page.every(k=>!images[k]),'Retired page rendered after exit');
      }
      return {keys,knobs,key,dial,appear,leave,touch,time,png};
    }
    for(const [index,id] of cities.entries()){
      const [name,,hour]=city[id];
      const {keys,knobs,key,dial,appear,leave,touch,time,png}=screen(id);
      const strip=()=>knobs.map(k=>frames[k]);
      const expected=hour+':15';
      const live=()=>dial(5)==='Time|Live'&&time()===expected;
      const marker=log('markets.log');
      tap(id);await appear();
      await until(()=>live()&&dial(1)==='City|'+name&&key(7)===name+'|UTC'+offset[id]&&
        png().every(x=>x?.startsWith('PNG:')),id+' • correct city, clock and 27 PNG tiles');
      assert.equal(key(0),'Back');assert.equal(key(1),'FRI|18Dec');
      assert.equal(new Set(strip()).size,6);
      await until(()=>dial(0)?.includes(['|Rain|','|Thunderstorm|','|Heavysnow|'][index]),'Current city weather');
      assert.match(dial(2),/Sunrise\|\d\d:\d\d$/);
      assert.match(dial(3),/Sunset\|\d\d:\d\d$/);
      assert.match(dial(4),/Solarnoon\|\d\d:\d\d$/);
      const sky=png(),analog=images[keys[8]];
      assert.ok(new Set(sky).size>=18,'Duplicated city tiles');
      scenes.add(sky.join(','));
      await until(()=>png().some((f,i)=>f!==sky[i])&&images[keys[8]]!==analog,id+' • animated skyline and seconds hand');
      turn(knobs[5],2);
      await until(()=>dial(5)==='Reset|+00:30'&&time()===hour+':45','Scrub 30 minutes ahead');
      await until(()=>dial(0).includes('|Fog|Hourly'),'Hourly weather on scrub');
      push(knobs[5]);await until(live,'Push scrub resets the clock');
      if(id==='berlin'){
        turn(knobs[1],1);
        await until(()=>dial(1)==='City|SãoPaulo'&&time()==='15:15','Turn city selector');
        touch(1);await until(()=>dial(1)==='City|NewYork'&&time()==='13:15','Touch city selector');
        push(knobs[1]);await until(()=>dial(1)==='City|Berlin'&&live(),'Push city selector');
        for(const i of [2,3,4]){
          const target=dial(i).split('|').at(-1);
          if(i===3)touch(i);else push(knobs[i]);
          await until(()=>dial(5).startsWith('Reset|')&&time()===target,'Jump to '+target);
          touch(5);await until(live,'Return to live local time');
        }
        push(knobs[0]);
        await until(()=>dial(0).startsWith('Stoptour|')&&dial(5)==='Reset|Tour','Start 24-hour tour');
        await until(()=>time()==='19:30','Tour advances every half second');
        touch(0);await until(()=>live()&&dial(0).startsWith('Playday|'),'End tour');
        for(const i of [0,2,3,4])turn(knobs[i],1);
        await sleep(100);healthy();
      }
      await leave([0,24,35][index]);
      assert.equal(log('markets.log'),marker,'Skyline requested a quote or news');
      assert.equal(queries().length,0,'Skyline accessed calendar');
      console.log('PASS',name,expected,'• clock row, 27 animated PNG tiles, six strip panels, scrub, exit');
    }
    assert.equal(scenes.size,3,'Expected three distinct skylines');
    for(const id of ['date',...cities]){
      const {keys,key,dial,appear,leave}=screen('calendar-'+id);
      const [name,zone,hour]=city[id];
      if(id==='date')tap(id);else await hold(id);
      await appear();
      await until(()=>key(35)==='Back'&&dial(0).includes(name)&&dial(1).includes('|Month|')&&
        dial(3).includes(hour+':')&&queries().some(q=>q.zone===zone),'Route to calendar in '+zone);
      assert.ok(keys.every(k=>!frames[k].startsWith('PNG:')),'A previous skyline frame reached calendar');
      if(id==='date'){
        await until(()=>key(26)==='Linkevents','No automatic permission request');
        assert.ok(queries().every(q=>!q.request));
        tap(keys[26]);
      }
      await until(()=>dial(4).includes('Berlinstandup')&&key(26)==='Calendar','Synthetic events in '+zone);
      await leave(35);
      console.log('PASS',id==='date'?'Date tap':name+' hold','• calendar, correct zone and Back');
    }
    await sleep(330);healthy();
    assert.equal(queries().filter(q=>q.request).length,1);
    assert.match(log('markets.log'),/^H+$/);
    assert.deepEqual(switches,[]);
    assert.equal(Object.keys(images).length,home.length,'Unexpected post-exit rendering');
    assert.doesNotMatch(status(),/Event error|Clock render/);
    console.log('PASS isolated skyline and calendar routing, no audio writes, launches or live data');
  }finally{
    clearTimeout(abort);
    ws?.terminate();server.close();
    if(proc&&proc.exitCode===null&&!proc.signalCode){proc.kill();await once(proc,'exit')}
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
