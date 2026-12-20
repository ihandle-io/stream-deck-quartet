'use strict';
if(process.platform!=='darwin'){console.log('Mac fixture skipped on this host');process.exit(0)}
// Offline wire test. Run with Node 24 in work/build. No Deck, apps or online feeds.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {WebSocketServer}=require('ws'),{spawn}=require('node:child_process');
const {once}=require('node:events'),{setTimeout:sleep}=require('node:timers/promises');
const src=path.join(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const font=require(path.join(src,'glyphs.json'));
const letters=new Map(Object.entries(font).map(([k,[w,d]])=>[d,k]));
const device='testDevice', prefix='com.danieltostes.meridian.';
const markets='eur usd eurusd btc ibov dow stoxx gold ant'.split(' ');
const sky=['outside','rain','range','uv','air'];
const audio=['mic','output','mix','slack','chrome'],dials=[...audio,'dial'];
const assistant=['recap','usage','model','effort','speed'];
const contexts=[...markets,...'date berlin spcity nyc'.split(' '),...sky,'code','call','notes',...assistant,...dials];
const files=['settings.cjs','media-player.cjs','mac-desktop.cjs','plugin.js','wx-data.cjs','wx-mode.cjs','wx-view.cjs','faces.cjs','art.cjs','glyphs.json','chart.cjs','ranges.cjs','chart-mode.cjs','system-history.cjs','system-chart.cjs','signal-colors.cjs','market-strip.cjs','assistant.cjs','calendar.cjs','cal-view.cjs','cal-time.cjs','cal-source.cjs',...fs.readdirSync(src).filter(f=>f.startsWith('clock-'))];
const dialAction=context=>context.startsWith('panel-')?context.split('-').at(-1):context;
function read(uri){
  const svg=Buffer.from(uri.split(',')[1],'base64').toString('utf8');
  assert.ok(svg.startsWith('<svg ')&&!/undefined|NaN/.test(svg));
  return [...svg.matchAll(/<g fill="[^"]+"(?: transform="[^"]+")?>(.*?)<\/g>/g)]
    .map(g=>[...g[1].matchAll(/<path transform="[^"]+" d="([^"]+)"/g)].map(p=>letters.get(p[1])).join('')).join('|');
}
async function main(){
 for(const name of files)fs.accessSync(path.join(src,name));
 const dir=fs.mkdtempSync(path.join(__dirname,'offline-test-'));
 const server=new WebSocketServer({host:'127.0.0.1',port:0});
 let proc,ws;
 try {
  const settings=path.join(dir,'Library','Application Support','Meridian');
  fs.mkdirSync(settings,{recursive:true});
  fs.writeFileSync(path.join(settings,'settings.json'),JSON.stringify({showEventTitles:true}));
  for(const name of files)fs.copyFileSync(path.join(src,name),path.join(dir,name));
  // Weather timelines use deterministic hourly data and never touch Open-Meteo in this test.
  fs.appendFileSync(path.join(dir,'wx-data.cjs'),`
    module.exports.load=async()=>{
      const values=Array.from({length:24*18},(_,i)=>i);
      const time=values.map(i=>Date.parse('2026-12-11T23:00:00Z')/1000+3600*i);
      return parse({hourly:{time,temperature_2m:values.map(i=>i%12),weather_code:values.map(()=>2),precipitation_probability:values.map(i=>i%100),uv_index:values.map(i=>i%6)}},{hourly:{time,european_aqi:values.map(i=>i%55)}});
    };
  `);
  fs.writeFileSync(path.join(dir,'feeds.cjs'),[
    'const q=price=>({price,change:.23,week:-1.9,yearLow:5.12,yearHigh:7.18,time:Date.now()-60000});',
    'exports.getMarkets=async()=>({eur:q(6.049),usd:q(5.613),eurusd:q(1.0842),btc:q(68450),ibov:q(160001),dow:q(49020),stoxx:q(579.2),gold:q(139.5872),ant:q(121.466)});',
    'exports.getWeather=async()=>[{temp:6,lo:2,hi:8,rain:30,aqi:32,uv:1,code:0},{temp:8,lo:4,hi:10,rain:55,aqi:37,uv:2,code:63}];'
  ].join(' '));
  fs.writeFileSync(path.join(dir,'intraday.cjs'),`
    const fs=require('node:fs');
    exports.getSeries=async (id,rangeId)=>{
      fs.appendFileSync('days.log',id+'\\n');
      const end=Math.floor(Date.now()/60000)*60000;
      const points=Array.from({length:361},(_,i)=>[
        end-(360-i)*60000,6.065+0.015*Math.cos(i/17)+0.01*Math.sin(i/9)
      ]);
      points[90][1]=6.04;points[180][1]=6.09;
      return {id,points,rangeId,reference:rangeId==='1d'?undefined:points[0][1],previous:rangeId==='1d'?6.0855:null,high:6.09,low:6.04,open:6.08,highTime:points[180][0],lowTime:points[90][0],yearLow:5.12,yearHigh:7.18,timeZone:'Europe/London',source:'Yahoo Finance'};
    };
  `);
  fs.writeFileSync(path.join(dir,'news.cjs'),`
    const fs=require('node:fs');
    exports.getNews=async id=>{
      fs.appendFileSync('news.log',id+'\\n');
      if(id==='ant')throw Error('Offline test provider unavailable');
      return [
        {title:'Alpha markets open higher',source:'North desk',time:Date.now()-60000,url:'https://news.google.com/rss/articles/AAAA'},
        {title:'Bravo markets close lower',source:'South desk',time:Date.now()-120000,url:'https://news.google.com/rss/articles/BBBB'}
      ];
    };
  `);
  for(const [name,ids] of [['volume',audio.slice(0,2)],['wave',audio.slice(2)]]){
    fs.writeFileSync(path.join(dir,name+'.cjs'),`
      const assert=require('node:assert/strict');
      const ids=${JSON.stringify(ids)};
      module.exports=function(onState,debug) {
        let active=false;
        const states=Object.fromEntries(ids.map(id=>[id,{available:true,level:50,muted:false}]));
        function publish(id) {
          assert.ok(active&&ids.includes(id),'Wrong audio backend or inactive control: '+id);
          onState(id,{...states[id]});
        }
        return {
          start(){if(!active){active=true;ids.forEach(publish)}},
          stop(){active=false},
          rotate(id,ticks){states[id].level+=3*ticks;publish(id)},
          toggle(id){states[id].muted=!states[id].muted;publish(id)}
        };
      };
    `);
  }
  const launches=path.join(dir,'launches.log'),chatFile=path.join(dir,'mock-chat.log'),usageFile=path.join(dir,'mock-usage.log');
  fs.writeFileSync(path.join(dir,'usage.cjs'),`
    exports.readUsage=async()=>{
      require('node:fs').appendFileSync('mock-usage.log','R');
      return {windows:[{used:12,mins:10080,reset:Date.now()+1e7}]};
    };
  `);
  // Only a newly generated executable under this disposable test directory can
  // run. Never copy or invoke the actual desktop integration or Codex CLI.
  fs.writeFileSync(path.join(dir,'MacChat'),`#!${process.execPath}
    const [arg]=process.argv.slice(2);
    if(process.argv.length!==3||!['check','recap','model','effort','speed'].includes(arg))process.exit(82);
    require('node:fs').appendFileSync(require('node:path').join(__dirname,'mock-chat.log'),arg+'\\n');
    console.log(arg==='model'?'model:GPT-5.5':arg==='effort'?'effort:High':'ok');
  `,{mode:0o700});
  fs.writeFileSync(path.join(dir,'guard.cjs'),[
    'const real=Date.now.bind(Date),t=real(); Date.now=()=>Date.parse("2026-12-18T18:15:10Z")+real()-t;',
    'const deny=()=>{console.error("Disallowed external action");process.exit(81)};',
    'global.fetch=deny; const cp=require("node:child_process"),{spawn,execFile}=cp; cp.exec=cp.spawnSync=cp.execSync=cp.execFileSync=cp.fork=deny;',
    'const mockFile=require("node:path").join(__dirname,"MacChat");',
    'const allowed=(file,args)=>file===mockFile&&Array.isArray(args)&&args.length===1&&["check","recap","model","effort","speed"].includes(args[0]);',
    'cp.execFile=(file,args,opts,cb)=>{if(!allowed(file,args))deny();return execFile(mockFile,args,{cwd:__dirname,env:{HOME:__dirname}},typeof opts==="function"?opts:cb)};',
    'cp.spawn=(file,args,opts)=>{',
    'if(allowed(file,args))return spawn(mockFile,args,{cwd:__dirname,env:{HOME:__dirname},stdio:"pipe"});',
    'if(file!=="/usr/bin/open"||args.length!==2||args[0]!=="-b"||!["com.apple.iCal","com.apple.weather","com.microsoft.VSCode","com.obsbot.OBSBOT_Center","com.apple.Notes"].includes(args[1]))deny();',
    'require("node:fs").appendFileSync("launches.log",JSON.stringify([file,...args])+"\\n");',
    'const child=new (require("node:events").EventEmitter)();child.unref=()=>{};process.nextTick(()=>{child.emit("exit",0);child.emit("close",0)});return child;',
    '};'
  ].join(' '));
  await once(server,'listening');
  const conn=once(server,'connection');
  proc=spawn(process.execPath,['-r','./guard.cjs','plugin.js','-port',String(server.address().port),'-pluginUUID','meridian-offline-test','-registerEvent','registerPlugin'],{cwd:dir,env:{HOME:dir,TMPDIR:dir},stdio:'inherit'});
  const abort=setTimeout(()=>proc.kill(),40000); abort.unref();
  [ws]=await Promise.race([conn,once(proc,'exit').then(([code])=>{throw Error('Plugin exited at startup: '+code)})]);
  const frames={},images={},errors=[],switches=[],opened=[];let registered=false;
  ws.on('message',raw=>{
    try {
      const {event,uuid,context,payload,device:target}=JSON.parse(raw);
      if(event==='registerPlugin'){assert.equal(uuid,'meridian-offline-test');registered=true;return}
      if(event==='openUrl'){opened.push(payload.url);return;}
      if(event==='showOk'&&assistant.includes(context))return;
      if(event==='switchToProfile'){
        assert.equal(target,device);
        switches.push(payload);
        return;
      }
      const encoder=dials.includes(dialAction(context))||context==='scrub';
      assert.equal(event,encoder?'setFeedback':'setImage');
      const uri=encoder?payload.panel:payload.image;
      frames[context]=read(uri);
      images[context]=uri;
    }catch(e){errors.push(e)}
  });
  function send(event,context,payload={}){
    const action=dialAction(context);
    const chart=context.startsWith('chart-'),encoder=context==='scrub'||dials.includes(action);
    const pos=chart?Number(context.split('-').at(-1)):contexts.indexOf(context);
    const coordinates=encoder?{row:0,column:context==='scrub'?5:dials.indexOf(action)}:{row:Math.floor(pos/9)+(chart?0:1),column:pos%9};
    ws.send(JSON.stringify({event,context,device,action:prefix+(chart?'chart':action),
      payload:{controller:encoder?'Encoder':'Keypad',coordinates,settings:{},...payload}}));
  }
  const tap=async(id,ms=0)=>{send('keyDown',id);if(ms)await sleep(ms);send('keyUp',id)};
  const press=id=>{send('dialDown',id);send('dialUp',id)};
  async function until(predicate,description,attempts=240){
    for(let i=0;i<attempts;i++){
      if(errors.length)throw errors[0];
      if(proc.exitCode!==null||proc.signalCode)throw Error('Plugin exited during '+description);
      if(registered&&predicate())return;
      await sleep(12);
    }
    console.log('Last renders:',frames,'switches:',switches);
    throw Error('Timed out waiting for '+description);
  }
  const check=test=>until(()=>Object.entries(test).every(([k,v])=>v instanceof RegExp?v.test(frames[k]):frames[k]===v),JSON.stringify(test));
  function disappear(ids){
    for(const id of ids){send('willDisappear',id);delete frames[id];delete images[id]}
  }
  async function expectSwitch(expected){
    await until(()=>switches.length>0,'profile switch '+JSON.stringify(expected));
    assert.deepEqual(switches.splice(0),[expected]);
  }
  for(const id of contexts)send('willAppear',id);
  const clocks={berlin:'Berlin|19:15',spcity:'SãoPaulo|15:15',nyc:'NewYork|13:15',date:'FRI|18|DEC'};
  const original={gold:'GOLD|139,59|USD/g',eur:'EUR/BRL|6,05|+0,23%',usd:'USD/BRL|5,61|+0,23%',eurusd:'EUR/USD|1,0842|+0,23%',btc:'BTC/USD|68.450|+0,23%',ant:'ANT|121,47|+0,23%'};
  const channels={mic:'Mic',output:'Output',mix:'Allaudio',slack:'Slack',chrome:'Chrome'};
  const levels=Object.fromEntries(audio.map(id=>[id,channels[id]+'|50%']));
  await check({...original,...clocks,...levels,rain:'Rain|30%',dial:'Timer|25min',code:'Code',call:'Call',notes:'Notes',usage:/88%/});
  console.log('Registered and displayed',Object.keys(frames).length,'unique frames');
  const log=path.join(dir,'days.log'),newsLog=path.join(dir,'news.log');
  const sawRequest=(file,id)=>fs.existsSync(file)&&fs.readFileSync(file,'utf8').trim().split('\n').includes(id);
  const homeAudio=Object.fromEntries(audio.map(id=>[id,images[id]]));
  for(const [index,id] of markets.entries()){
    await tap(id);
    await expectSwitch({profile:'profiles/meridian-day',page:0});
    disappear(contexts);
    const keys=Array.from({length:36},(_,k)=>'chart-'+id+'-'+k);
    // Chart dials have the same action UUIDs but distinct instance contexts.
    const panel=ch=>'panel-'+id+'-'+ch;
    const chartAudio=audio.map(panel);
    const chart=[...keys,...chartAudio,'scrub'];
    for(const ctx of chart)send('willAppear',ctx);
    await until(()=>sawRequest(log,id)&&sawRequest(newsLog,id)&&
      chart.every(ctx=>images[ctx]),id+' day data, news request, 36 chart tiles and six panels');
    await sleep(100);
    assert.ok(new Set(keys.map(k=>images[k])).size>1,id+' chart duplicated the same tile everywhere');
    const dataStrip=()=>audio.every(ch=>images[panel(ch)]&&images[panel(ch)]!==homeAudio[ch]&&frames[panel(ch)]!==levels[ch]);
    const touch=ch=>send('touchTap',panel(ch),{hold:false,tapPos:[100,50]});
    const newsPanels=()=>chartAudio.slice(2).map(ctx=>images[ctx]).join('');
    const story=()=>chartAudio.slice(2).map(ctx=>frames[ctx]).join('').replaceAll('|','').toLowerCase();
    await until(dataStrip,id+' data in five former audio regions');
    if(id==='ant'){
      await check({[panel('mix')]:/^High.*Berlin\|\d\d:\d\d$/,[panel('slack')]:/^Low.*Berlin\|\d\d:\d\d$/,[panel('chrome')]:'Headlines|Nonews'});
      assert.doesNotMatch(story(),/alpha|bravo/,'A provider failure must not display news from the prior symbol');
    }else{
      await until(()=>story().includes('alpha'),id+' first story');
      const first=newsPanels();
      touch('chrome');
      await until(()=>newsPanels()!==first&&story().includes('bravo'),id+' next story on Chrome panel tap');
      const second=newsPanels();
      touch('mix');
      await until(()=>newsPanels()!==second&&story().includes('alpha'),id+' other story on Mix panel tap');
    }
    if(id==='gold'){
      await check({[keys[2]]:/^USD\/g\|/,scrub:/USD\/g$/,[panel('mic')]:/USD\/g$/,[panel('output')]:'1day|6,04|6,09'});
    }
    if(id==='eurusd'){
      await check({[keys[1]]:'1DAY|EUR/USD',[panel('mic')]:/^1\.000EUR\|US\$/,[panel('output')]:'1day|6,0400|6,0900'});
      touch('mic');
      await check({[panel('mic')]:/^vsclose\|[+-]?\d+,\d{4}USD$/});
    }
    if(id==='eur'){
      const primary=images[panel('mic')],daily=images[panel('output')];
      await check({[panel('mic')]:/^1\.000EUR\|R\$/,[panel('output')]:'1day|6,0400|6,0900'});
      touch('mic');
      await until(()=>images[panel('mic')]!==primary,'touch cycles primary chart metric');
      await check({[panel('mic')]:/^vsclose\|/});
      touch('output');
      await until(()=>images[panel('output')]!==daily,'touch selects 52-week range');
      await check({[panel('output')]:'52weeks|5,1200|7,1800'});
      touch('output');
      await until(()=>images[panel('output')]===daily,'touch restores daily range');
    }
    const choose=ticks=>send('dialRotate',panel('output'),{ticks});
    if(id==='eur'){
      for(const [ticks,label] of [[-1,'4hours'],[-1,'1hour'],[-1,'15min'],[4,'1week'],[1,'1month'],[1,'3months'],[1,'6months'],[1,'1year'],[1,'5years']]){
        choose(ticks);
        await check({[panel('output')]:label+'|6,0400|6,0900',[keys[1]]:label.toUpperCase()+'|EUR/BRL'});
        const old=images.scrub;
        send('dialRotate','scrub',{ticks:-1});
        await until(()=>images.scrub!==old,'cursor moves on '+label);
        press('scrub');
        await until(()=>images.scrub===old,'cursor returns on '+label);
      }
    }else{
      choose(1);await check({[panel('output')]:/^1week\|/});
    }
    press(panel('output'));
    await check({[keys[1]]:/^1DAY\|/,[panel('output')]:/^1day\|/});
    const before=images.scrub;
    send('dialRotate','scrub',{ticks:-12});
    await sleep(130);
    if(images.scrub===before)send('dialRotate','scrub',{ticks:18});
    await until(()=>images.scrub!==before,id+' scrub panel to change after rotation');
    // Rotate different dials across visits, including a visit with failed news.
    const ch=audio[index%audio.length],ctx=panel(ch);
    const chartLevels=Object.fromEntries(audio.map(a=>[panel(a),levels[a]]));
    if(ch==='output')send('touchTap',ctx,{hold:true,tapPos:[100,50]});
    for(const a of audio)if(a==='output'||ch==='output')delete chartLevels[panel(a)];
    send('dialRotate',ctx,{ticks:1});
    await check({...chartLevels,[ctx]:channels[ch]+'|53%'});
    press(ctx);await check({[ctx]:channels[ch]+'|MUTE'});
    press(ctx);await check({[ctx]:channels[ch]+'|53%'});
    send('dialRotate',ctx,{ticks:-1});await check({...chartLevels,[ctx]:levels[ch]});
    if(ch==='output')touch('output');
    await check({[panel('output')]:/^1day\|/});
    if(id==='eur')await until(dataStrip,'temporary audio overlay reverts to chart information',350);
    await tap(keys[Math.round(index*35/(markets.length-1))]);
    await expectSwitch({});
    disappear(chart);
    for(const ctx of contexts)send('willAppear',ctx);
    await check({...original,...clocks,...levels,dial:'Timer|25min'});
    assert.ok(audio.every(a=>images[a]===homeAudio[a]),id+' dashboard audio did not restore');
    assert.ok(chartAudio.every(ctx=>!images[ctx]),id+' old chart panel rendered after disappearance');
    assert.ok(!fs.existsSync(launches),'Chart interaction unexpectedly launched an app or article');
  }
  console.log('PASS all nine markets, 36 chart tiles, scrub dial, chart-key return and dashboard restoration');
  console.log('PASS news navigation and outage, chart ranges, metrics, temporary audio controls, mute and restoration');
  for(const id of audio){
    send('dialRotate',id,{ticks:2});await check({[id]:channels[id]+'|56%'});
    press(id);await check({[id]:channels[id]+'|MUTE'});
    press(id);await check({[id]:channels[id]+'|56%'});
    send('dialRotate',id,{ticks:-2});await check({...levels,dial:'Timer|25min'});
  }
  console.log('PASS all five audio dials, routing, level, press to mute/unmute');
  send('dialRotate','dial',{ticks:2});await check({dial:'Timer|27min'});
  press('dial');await check({dial:'Running|27:00'});
  await check({dial:'Running|26:59'});
  press('dial');await check({dial:/^Paused\|26:5\d$/});
  const paused=frames.dial;
  await sleep(1100);assert.equal(frames.dial,paused,'Paused timer must not tick');
  press('dial');await check({dial:paused.replace('Paused','Running')});
  send('touchTap','dial');await check({dial:'Timer|27min'});
  console.log('PASS timer dial, start, countdown, pause, resume, touch reset');
  await tap('eurusd',740); await check({eur:'100EUR|604,90|BRL',usd:'100USD|561,30|BRL',eurusd:'100EUR|108,42|USD',btc:'100BTC|6.845.000|USD',dial:'Convert|×100'});
  send('dialRotate','dial',{ticks:2});await check({dial:'Convert|×120',eur:'120EUR|725,88|BRL',eurusd:'120EUR|130,10|USD'});
  send('touchTap','dial');await check({...original,...clocks,dial:'Timer|27min'});
  await tap('ibov',740);await check({ibov:'IBOV|160.001|1W-1,90%'});
  await tap('eur',1700);await check({eur:'18Dec|19:14|Berlin'});
  assert.deepEqual(switches,[],'long and very long holds should stay on the dashboard');
  console.log('PASS prices, conversion, dial, index week, as-of time');
  // Full-grid timezone navigation and animated clocks are exercised by the wire tests in ../calendar.
  await check({...clocks,dial:'Timer|27min'});
  const apps={date:'com.apple.iCal',code:'com.microsoft.VSCode',call:'com.obsbot.OBSBOT_Center',notes:'com.apple.Notes'};
  const expected=[],actual=()=>fs.existsSync(launches)?fs.readFileSync(launches,'utf8').trim().split('\n').map(s=>JSON.parse(s)):[];
  for(const [id,bundle] of Object.entries(apps)){
    await tap(id,id==='date'?740:0);expected.push(['/usr/bin/open','-b',bundle]);
    await until(()=>actual().length>=expected.length,'open '+bundle);
    assert.deepEqual(actual(),expected);
  }
  await check({outside:'Berlin|6°',rain:'Rain|30%'});
  await tap('rain',740);await check({outside:'Tomorrow|8°',rain:'Rain|55%',range:'Lo/Hi|4°/10°',uv:'UV|2,0',air:'EUAQI|37'});
  await tap('date',740);expected.push(['/usr/bin/open','-b','com.apple.iCal']);await until(()=>actual().length>=expected.length,'date hold');await check({outside:'Berlin|6°',rain:'Rain|30%'});
  assert.deepEqual(actual(),expected,'Only the date hold opens Calendar');
  console.log('PASS app launch arguments, weather and date holds');
  for(const [index,id] of sky.entries()){
    await tap(id);await expectSwitch({profile:'profiles/meridian-day',page:0});
    disappear(contexts);
    const keys=Array.from({length:36},(_,k)=>'chart-'+id+'-'+k);
    const dial=k=>'panel-'+id+'-'+audio[k];
    const chart=[...keys,...audio.map((_,k)=>dial(k)),'scrub'];
    for(const ctx of chart)send('willAppear',ctx);
    await until(()=>chart.every(ctx=>images[ctx])&&frames[dial(0)]?.includes('Today'),id+' full weather');
    assert.match(frames[dial(0)],/BERLIN/);
    const start=frames.scrub;
    send('dialRotate','scrub',{ticks:-1});await until(()=>frames.scrub!==start,id+' previous');
    press('scrub');await check({scrub:start});
    send('dialRotate',dial(1),{ticks:1});await check({[dial(1)]:id==='range'?/24hours/:/8hours/});
    await tap(keys[6]);await check({[dial(0)]:/Wind/});
    send('dialRotate',dial(0),{ticks:1});await check({[dial(0)]:/Humidity/});
    press(dial(2));press(dial(3));press(dial(4));
    assert.deepEqual(actual(),expected,'taps and dials stay on the Deck');
    if(!index){
      await tap(keys[26]);expected.push(['/usr/bin/open','-b','com.apple.weather']);
      await until(()=>actual().length===expected.length,'Mac Weather shortcut');assert.deepEqual(actual(),expected);
    }
    await tap(keys[35]);await expectSwitch({});disappear(chart);
    for(const ctx of contexts)send('willAppear',ctx);
    await check({...clocks,...levels,dial:'Timer|27min'});
  }
  console.log('PASS five weather charts, dial routing, Mac Weather shortcut, Back and audio restoration');
  const calls=()=>fs.existsSync(chatFile)?fs.readFileSync(chatFile,'utf8').trim().split('\n').filter(cmd=>cmd!=='check'):[];
  const commands=[];
  assert.deepEqual(calls(),[],'Showing a key should not execute its command');
  assert.deepEqual(opened,[]);
  for(const id of assistant.filter(id=>id!=='usage')){
    await until(()=>images[id],id+' key appeared');
    send('keyDown',id);
    await sleep(90);
    assert.deepEqual(calls(),commands,id+' should wait for release');
    send('keyUp',id);commands.push(id);
    await until(()=>calls().length>=commands.length,id+' command on release');
    if(id==='model')await check({model:/^Model\|.*GPT-5\.5/i});
    if(id==='effort')await check({effort:/^Effort\|.*High/i});
    await sleep(120);
    send('keyUp',id); // Duplicate release after completion must be ignored.
    await sleep(120);
    assert.deepEqual(calls(),commands,'Exactly one dispatch per '+id+' press');
  }
  assert.deepEqual(opened,[],'No URL before a usage tap');
  const left='Usage|88%|Weekleft',reset=/^Reset\|\d\d:\d\d\|[A-Za-z]{3}\d{1,2}[A-Za-z]{3}$/;
  const usageReads=()=>fs.readFileSync(usageFile,'utf8').length;
  await check({usage:left});
  send('keyDown','usage');await sleep(90);assert.equal(frames.usage,left);
  send('keyUp','usage');
  await check({usage:reset});
  send('keyUp','usage');
  await sleep(100);assert.match(frames.usage,reset,'Duplicate release changed usage view');
  await tap('usage');await check({usage:'Usage|12%|Weekused'});
  await tap('usage');await check({usage:left});
  await tap('usage');await check({usage:reset});
  const reads=usageReads();
  await tap('usage',770);
  await until(()=>usageReads()===reads+1,'Usage hold refreshes once');
  await check({usage:left});
  assert.deepEqual(opened,[],'Usage must remain on the device for taps and holds');
  assert.deepEqual(calls(),commands,'Usage must not execute a MacChat action');
  assert.deepEqual(actual(),expected,'No extra app launches from assistant controls');
  console.log('PASS assistant release dispatch, duplicate suppression, model/effort values, local usage views and hold refresh');
  for(const id of contexts)send('willDisappear',id);
  await sleep(50);
  for(const id of contexts){delete frames[id];send('willAppear',id)}
  await check({...original,...clocks,...levels,dial:'Timer|27min'});
  assert.deepEqual(switches,[]);
  assert.deepEqual(opened,[],'No URLs should be launched during this run');
  assert.deepEqual(calls(),commands);
  assert.ifError(errors[0]);
  assert.equal(Object.keys(frames).length,contexts.length);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,'Library/Logs/Meridian/status.log'),'utf8'),/Event error/);
  console.log('PASS page exit/re-entry');
 } finally {
  ws?.terminate();server.close();if(proc&&proc.exitCode===null&&!proc.signalCode){proc.kill();await once(proc,'exit')}
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
