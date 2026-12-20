'use strict';
// Simulate both platforms in this test process. All configuration is in a
// temporary home. There are no live providers, network calls or UI actions.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {setTimeout:sleep}=require('node:timers/promises');
const plugin=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const box=fs.mkdtempSync(path.join(os.tmpdir(),'quartet-settings-'));
const file=name=>path.join(plugin,name+'.cjs');
const load=name=>require(file(name));
const config=()=>{delete require.cache[file('settings')];return load('settings')};
const glyphs=require(path.join(plugin,'glyphs.json'));
const lookup=new Map(Object.entries(glyphs).map(([c,[,d]])=>[d,c]));
const label=svg=>[...svg.matchAll(/<path transform="[^"]+" d="([^"]+)"/g)].map(m=>lookup.get(m[1])||'').join('');
const city={lat:35.68,lon:139.69,label:'Tokyo',zone:'Asia/Tokyo'};
const stamp=Date.parse('2026-10-31T16:15:00Z');
const urls=[];
Date.now=()=>stamp;
global.fetch=async input=>{
 const url=new URL(input);
 urls.push(url);
 const detailed=url.searchParams.has('past_days'),air=url.hostname.startsWith('air-quality');
 const hours=Array.from({length:48},(_,i)=>Date.parse('2026-10-31T15:00:00Z')/1000+3600*i);
 const current={time:'2026-11-01T01:15',temperature_2m:12,weather_code:0,european_aqi:45,is_day:0};
 const daily={time:['2026-11-01','2026-11-02'],sunrise:[hours[6],hours[30]],sunset:[hours[18],hours[42]]};
 const hourly=detailed?{time:hours,temperature_2m:hours.map(()=>12),weather_code:hours.map(()=>0),european_aqi:hours.map(()=>45)}:
   {time:['2026-11-02T12:00'],temperature_2m:[21],weather_code:[0],european_aqi:[17],is_day:[1]};
 return {ok:true,json:async()=>({current,hourly,daily:air?undefined:daily})};
};

function reset(){
 for(const key of Object.keys(require.cache))if(key.startsWith(plugin+path.sep))delete require.cache[key];
}
async function testCalendar(win,show){
 reset();
 let reads=0;
 const provider=file(win?'win-calendar':'cal-source');
 require.cache[provider]={loaded:true,exports:async ({request})=>{
   reads++;assert.equal(request,false);
   return {status:'ready',events:[{title:'TestMeeting',color:'#DD3322',start:stamp-60000,end:stamp+60000}]};
 }};
 const frames=[],log=[];
 const cal=load('calendar')({send:(kind,id,data)=>frames.push(label(Buffer.from(data.image.split(',')[1],'base64').toString())),
    debug:s=>log.push(s),switchProfile(){}});
 try{
   cal.open('fake','date',stamp);
   for(let i=0;i<36;i++)cal.handle({device:'fake',action:'meridian.chart',context:String(i),event:'willAppear',payload:{settings:{slot:i}}});
   const expected=show?'TestMeeting':'Busy',panel=()=>label(cal.panel('fake','chrome')||'');
   for(let n=0;n<200&&!panel().includes(expected);n++)await sleep(15);
   assert(panel().includes(expected),'Unexpected calendar event summary');
   cal.interact('fake','mix','dialDown',{},'');
   for(let n=0;n<100&&!frames.join('').includes(expected);n++)await sleep(10);
   assert(frames.join('').includes(expected),'Unexpected event row');
   if(!show)assert.doesNotMatch(panel()+frames.join(''),/TestMeeting/);
   assert.equal(reads,1);assert.doesNotMatch(log.join(''),/TestMeeting/);
 }finally{cal.shutdown()}
}
async function exercise(win){
 Object.defineProperty(process,'platform',{value:win?'win32':'darwin',configurable:true});
 const folder=win?path.join(box,'Meridian'):path.join(box,'Library','Application Support','Meridian');
 const target=path.join(folder,'settings.json');
 fs.mkdirSync(folder,{recursive:true});
 const set=obj=>fs.writeFileSync(target,typeof obj==='string'?obj:JSON.stringify(obj));
 const defaults=config();
 assert.equal(defaults.forecast.label,'Berlin');assert.equal(defaults.marketNews,false);
 assert.equal(defaults.showEventTitles,false);assert.equal(defaults.marketFile,'');
 await testCalendar(win,false);
 for(const value of ['{','[]','null','x'.repeat(17000),
     {showEventTitles:'true',marketNews:1,marketFile:'https://example.invalid',forecast:{...city,zone:'Not/AZone'}},
     {marketFile:'relative/path',forecast:{...city,lat:-99}},
     {marketFile:'//host/share',forecast:{...city,lon:181}},
     {marketFile:'\\\\host\\share',forecast:{...city,zone:'UTC&extra=1'}},
     {marketFile:'file:///quotes.json',forecast:{...city,label:''}}]){
   set(value);assert.deepEqual(config(),defaults);
 }
 const marketFile=win?'D:\\Prices\\snapshot.json':'/tmp/Prices/snapshot.json';
 set('\uFEFF'+JSON.stringify({showEventTitles:true,marketNews:true,marketFile,forecast:city}));
 const settings=config();
 assert.equal(settings.marketFile,marketFile);assert(settings.marketNews&&settings.showEventTitles);
 assert.deepEqual(settings.forecast,city);assert(Object.isFrozen(settings.forecast));
 await testCalendar(win,true);
 urls.length=0;
 const days=await load('feeds').getWeather(),wx=load('wx-data'),forecast=await wx.load();
 assert.equal(days.length,2);assert.equal(days[0].isDay,0);assert.equal(days[1].temp,21);
 assert.equal(days[0].aqi,45);assert.equal(days[1].aqi,17);
 assert.equal(urls.length,4);
 for(const url of urls){
   assert.match(url.hostname,/^(api|air-quality-api)\.open-meteo\.com$/);
   assert.equal(url.searchParams.get('latitude'),String(city.lat));
   assert.equal(url.searchParams.get('longitude'),String(city.lon));
   assert.equal(url.searchParams.get('timezone'),city.zone);
   assert(!url.searchParams.has('label'));
 }
 assert.equal(wx.dateKey(stamp),'2026-11-01');assert.equal(wx.time(stamp),'01:15');
 assert(forecast.days[0].complete.outside);
 const details=load('wx-view').view({metric:'outside',zoom:2,data:forecast});
 assert.match(label(details.panels[0]),/TOKYO/);assert.match(label(details.panels[2+1]),/06:00Tokyo/);
 const faces=load('faces');
 const state={days,forecast:0,stats:{ramTotalGB:16},alt:new Set()};
 const tile=faces.face('outside',state);
 assert.match(label(tile),/Tokyo/);assert(tile.includes(faces.icon('moon',34,29,32,'#FFC078',1.9)));
 assert.equal(load('system-history').signals.mac[0],win?'Windows':'Mac');
 assert.doesNotMatch(label(faces.face('mac',state)),/M4/);
 for(const [zone,day,length] of [['Europe/Berlin','2026-03-29',23],['Europe/Berlin','2026-10-25',25],['Asia/Kathmandu','2026-05-12',24]]){
   set({forecast:{...city,zone}});
   reset();
   const helper=load('wx-data'),at=Date.parse(day+'T12:00Z');
   const time=Array.from({length:48},(_,i)=>at/1000+3600*(i-24));
   const sample=helper.parse({hourly:{time,temperature_2m:time.map(()=>12)}},null,at);
   const targetDay=sample.days.find(d=>d.key===day);
   assert.equal(targetDay.hours.length,length);
   assert(targetDay.complete.outside);
   assert(!sample.days[0].complete.outside);
 }
 console.log('PASS',win?'Windows':'macOS','settings, private and opt-in events, weather endpoints, dates, titles, system summary');
}
(async()=>{
 for(const k of ['HOME','USERPROFILE','APPDATA','LOCALAPPDATA'])process.env[k]=box;
 assert.equal(os.homedir(),box);
 try{await exercise(false);await exercise(true)}
 finally{fs.rmSync(box,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
