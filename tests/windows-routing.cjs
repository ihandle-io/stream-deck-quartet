'use strict';
// A separate disposable process runs this test. No native calls or network.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const assert=require('node:assert/strict'),cp=require('node:child_process');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const dir=path.resolve(process.argv[2]||path.join(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin'));
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'quartet-win-'));
process.on('exit',()=>fs.rmSync(folder,{recursive:true,force:true}));
for(const key of ['LOCALAPPDATA','APPDATA','HOME','USERPROFILE'])process.env[key]=folder;
delete process.env.MERIDIAN_MIX_PROCESS;
delete process.env.MERIDIAN_PRESENTMON_CSV;
Object.defineProperty(process,'platform',{value:'win32'});
const calendar=path.join(folder,'Meridian','calendar');
fs.mkdirSync(calendar,{recursive:true});
fs.writeFileSync(path.join(folder,'Meridian','settings.json'),JSON.stringify({showEventTitles:true}));
fs.writeFileSync(path.join(calendar,'sample.ics'),[
 'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Quartet//Fixture//EN','BEGIN:VEVENT','UID:local-1',
 'DTSTAMP:20251218T080000Z','SUMMARY:Sample event','DTSTART:20261218T100000Z','DTEND:20261218T103000Z','END:VEVENT','END:VCALENDAR',''].join('\r\n'));
const Real=global.Date,zero=Real.now();
global.Date=class extends Real{
 static now(){return Real.parse('2026-12-18T10:15:00Z')+Real.now()-zero}
 constructor(...args){if(args.length)super(...args);else super(global.Date.now())}
};
const ops=[],commands=[],alerts=[],panels={},switches=[],voices=['mic','output','mix','slack','chrome'];
global.fetch=async()=>{throw Error('offline')};
for(const method of ['spawnSync','exec','execSync','fork','execFileSync'])cp[method]=()=>{throw Error('Unexpected spawn')};
cp.execFile=(file,args,opts,cb)=>{
 assert.equal(path.basename(file),'win-desktop.exe');
 assert.equal(opts.windowsHide,true);assert.ok(fs.existsSync(file));
 ops.push(args[0]);setImmediate(()=>cb(null,({focus:'on',model:'model:GPT-5',effort:'effort:High',speed:'speed',copy:'copied'})[args[0]]||'ok'));
};
cp.spawn=(file,args,opts)=>{
 assert.ok(fs.existsSync(file));assert.equal(opts.windowsHide,true);
 const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
 child.kill=()=>{child.emit('close',null)};
 const name=path.basename(file);ops.push(name);
 if(name==='win-audio.exe'){
  child.stdin.on('data',d=>{commands.push(String(d).trim());setImmediate(()=>child.stdout.write(voices.map(id=>id+'|52|0\n').join('')+'.\n'))});
 }else if(name==='win-metrics.exe'){
  setImmediate(()=>child.stdout.write(JSON.stringify({cpu:15,ram:31,ramTotalGB:64,ramGB:20,gpu:9,cpuTemp:64,gpuTemp:55,up:2,down:134})+'\n'));
 }else if(name==='win-desktop.exe'){assert.equal(args[0],'awake')}
 else throw Error('Unexpected worker '+name);
 return child;
};
const letters=Object.fromEntries(Object.entries(require(path.join(dir,'glyphs.json'))).map(([k,[,d]])=>[d,k]));
function read(uri){
 if(!uri.includes('svg+xml'))return 'png';
 const svg=Buffer.from(uri.split(',')[1],'base64').toString('utf8');
 assert.ok(svg.startsWith('<svg ')&&!/NaN|undefined|Infinity/.test(svg));
 return [...svg.matchAll(/<path transform="[^"]+" d="([^"]+)"/g)].map(p=>letters[p[1]]||'').join('');
}
let ws;
global.WebSocket=class{
 constructor(){ws=this;this.bufferedAmount=0;this.readyState=1;setImmediate(()=>this.onopen())}
 send(line){
  const {event,context,payload}=JSON.parse(line);
  if(event==='setImage'||event==='setFeedback')panels[context]=read(payload.image||payload.panel);
  if(event==='switchToProfile')switches.push(payload.profile||'home');
  if(event==='showAlert')alerts.push(context);
 }
};
const emit=(event,id,ctx=id,payload={})=>ws.onmessage({data:JSON.stringify({event,device:'win-test',context:ctx,action:'com.danieltostes.meridian.'+id,payload})});
const tap=(id,ctx=id)=>{emit('keyDown',id,ctx);emit('keyUp',id,ctx)};
async function until(fn,what){for(let i=0;i<130;i++){if(fn())return;await delay(35)}throw Error('Timed out '+what+' '+JSON.stringify(panels).slice(0,480))}
const ids=['mac','cpu','ram','gpu','fps','focus','date','dial','code','call','notes','gpt','desk','awake','dictate','stop','chat','recap','model','effort','speed',...voices];
async function main(){
 process.argv.push('-port','11111','-pluginUUID','test','-registerEvent','registerPlugin');
 require(path.join(dir,'plugin.js'));
 for(const id of ids)emit('willAppear',id);
 await until(()=>panels.mac?.includes('64GB')&&panels.mix?.includes('52%'),'desktop metrics and mixer');
 assert.match(panels.mac,/Windows/);assert.match(panels.mix,/Activeapp/);
 for(const id of ['code','call','gpt','desk','notes','chat','dictate','stop','focus','awake','awake'])tap(id);
 for(const id of ['recap','model','effort','speed']){tap(id);await delay(25)}
 await until(()=>panels.focus?.includes('DNDon')&&panels.model?.includes('GPT-5'),'assistant and DND');
 for(const id of ['code','call','gpt','desk','notes','chat','dictate','stop','focus','win-desktop.exe','recap','model','effort','speed'])assert.ok(ops.includes(id),id);
 assert.match(panels.recap,/Draftadded/);
 emit('dialRotate','output','output',{ticks:-2});emit('dialDown','mic');
 await until(()=>commands.includes('turn|output|-2')&&commands.includes('mute|mic'),'audio routing');
 tap('date');assert.equal(switches.shift(),'profiles/meridian-day');
 for(const id of ids)emit('willDisappear',id);
 for(let i=0;i<36;i++)emit('willAppear','chart','tile'+i,{coordinates:{column:i%9,row:Math.floor(i/9)}});
 for(const id of voices)emit('willAppear',id);
 emit('willAppear','scrub');
 await until(()=>panels.chrome?.includes('Sampleevent')&&panels.output?.includes('Month'),'local ICS event');
 const before=commands.filter(x=>x!=='read').length;
 for(const [ticks,level] of [[-1,'3months'],[-1,'Year'],[2,'Month'],[1,'Day'],[1,'Hour']]){
  emit('dialRotate','output','output',{ticks});
  await until(()=>panels.output?.includes(level),'zoom '+level);
 }
 await until(()=>panels.tile10?.includes('Sample'),'event row');
 emit('dialDown','chrome');await until(()=>panels.tile27?.includes('Close'),'event details');
 assert.equal(commands.filter(x=>x!=='read').length,before);
 tap('chart','tile35');assert.equal(switches.shift(),'home');
 for(let i=0;i<36;i++)emit('willDisappear','chart','tile'+i);
 emit('willDisappear','scrub');
 assert.deepEqual(alerts,[]);
 const log=fs.readFileSync(path.join(folder,'Meridian','Logs','status.log'),'utf8');
 assert.doesNotMatch(log,/Sample event|Event error|Exception|TypeError/);
 console.log('PASS Windows routing, native command boundaries, mixer isolation, 36 keys, six panels, real ICS parsing, all five zoom levels, event detail and exit.');
}
main().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});
