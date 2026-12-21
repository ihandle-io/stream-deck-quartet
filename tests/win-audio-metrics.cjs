'use strict';
// Node 24. Default checks never touch the OS mixer or start a native worker.
// On a Windows machine, --windows-read-only additionally polls real endpoints
// and samples counters. Even in that mode this test never sends an audio write.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const os=require('node:os'),readline=require('node:readline');
const {EventEmitter,once}=require('node:events');
const {PassThrough}=require('node:stream');
const {setTimeout:sleep}=require('node:timers/promises');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const audio=require(path.join(root,'win-audio.cjs'));
const worker=require(path.join(root,'win-metrics.cjs'));
const ids=['mic','output','mix','slack','chrome'];

function checkPortable(name,subsystem=3){
  const b=fs.readFileSync(path.join(root,name+'.exe'));
  assert.equal(b.toString('ascii',0,2),'MZ');
  const pe=b.readUInt32LE(60);
  assert.equal(b.readUInt32LE(pe),0x4550);
  const optional=pe+24;
  assert.equal(b.readUInt16LE(optional),0x10b);
  assert.equal(b.readUInt16LE(optional+68),subsystem,'Unexpected helper subsystem');
  const cli=b.readUInt32LE(optional+96+14*8);
  assert.ok(cli>0);
  for(let n=0;n<b.readUInt16LE(pe+6);n++){
    const section=optional+b.readUInt16LE(pe+20)+n*40;
    const relative=cli-b.readUInt32LE(section+12);
    if(relative<0||relative>=b.readUInt32LE(section+16))continue;
    const flags=b.readUInt32LE(b.readUInt32LE(section+20)+relative+16);
    assert.equal(flags&0x20003,1,'Expected IL-only AnyCPU, no 32-bit preference');
    return;
  }
  assert.fail('CLR header not found');
}

async function offline(){
  checkPortable('win-audio');checkPortable('win-metrics');
  checkPortable('windows/Watch-MeridianFps',2);
  const processes=[],commands=[],last={};
  function launch(file,args,opts){
    assert.equal(file,path.join(root,'win-audio.exe'));
    assert.equal(opts.windowsHide,true);assert.ok(!opts.shell);assert.deepEqual(args,[]);
    const proc=new EventEmitter();
    proc.stdin=new PassThrough();proc.stdout=new PassThrough();
    proc.kill=()=>{proc.killed=true;proc.stdout.end()};
    proc.stdin.on('data',s=>commands.push(s.toString().trim()));
    processes.push(proc);return proc;
  }
  const mixer=audio((id,v)=>{last[id]=v},()=>{},launch);
  function reply(level=52,mute=0){
    const packet=ids.map(id=>id+'|'+(id==='slack'?'-':level)+'|'+mute+'\r\n').join('')+'.\r\n';
    const out=processes.at(-1).stdout;
    out.write(packet.slice(0,7));out.write(packet.slice(7));
  }
  mixer.start();mixer.start();
  assert.equal(processes.length,1);assert.deepEqual(commands,['read']);
  reply();
  assert.deepEqual(last.slack,{available:false,level:0,muted:false});
  assert.deepEqual(last.output,{available:true,level:52,muted:false});
  mixer.toggle('slack');mixer.rotate('mic',1.25);mixer.rotate('mic',0);mixer.rotate('mic');
  mixer.toggle('mix\nmute|chrome');assert.equal(commands.length,1);
  mixer.rotate('mic',2);mixer.rotate('chrome',1);mixer.rotate('chrome',2);
  assert.equal(last.mic.level,52,'Do not display speculative levels');
  assert.equal(commands.at(-1),'turn|mic|2');
  reply(58);assert.equal(commands.at(-1),'turn|chrome|3');reply(61);
  mixer.toggle('mix');assert.equal(commands.at(-1),'mute|mix');reply(61,1);
  assert.equal(last.mix.muted,true);mixer.toggle('mix');reply(61);
  mixer.rotate('output',-120);assert.equal(commands.at(-1),'turn|output|-100');reply(0);
  await sleep(900);assert.equal(commands.at(-1),'read');reply(33);
  assert.equal(last.output.level,33,'Missed an external volume change');
  processes[0].emit('close',1);
  assert.ok(ids.every(id=>!last[id].available));
  mixer.stop();mixer.start();reply(80);
  processes[0].emit('close',1);assert.equal(last.mix.level,80);
  mixer.stop();assert.ok(processes.every(p=>p.killed));
  const n=commands.length;mixer.rotate('mic',1);mixer.toggle('output');assert.equal(commands.length,n);

  const fake=(file,args,opts)=>({file,args,opts});
  const metric=worker('metrics',fake);
  assert.equal(metric.file,path.join(root,'win-metrics.exe'));assert.deepEqual(metric.args,['metrics']);
  assert.equal(metric.opts.windowsHide,true);assert.ok(!metric.opts.shell);assert.equal(worker('bogus',fake),null);
  const previous=process.env.MERIDIAN_PRESENTMON_CSV;
  try{
    delete process.env.MERIDIAN_PRESENTMON_CSV;assert.equal(worker('fps',fake),null);
    process.env.MERIDIAN_PRESENTMON_CSV='\\\\server\\example.csv';assert.equal(worker('fps',fake),null);
    process.env.MERIDIAN_PRESENTMON_CSV='C:\\data\\local frames.csv';
    assert.deepEqual(worker('fps',fake).args,['fps']);
  }finally{
    if(previous===undefined)delete process.env.MERIDIAN_PRESENTMON_CSV;
    else process.env.MERIDIAN_PRESENTMON_CSV=previous;
  }
  console.log('PASS AnyCPU headers, mock Core Audio bridge, polling, error handling, metrics and FPS routing');
}

async function fpsFixture(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'meridian-fps-'));
  const csv=path.join(dir,'frames.csv');
  const file=fs.openSync(csv,'w');
  // PresentMon 2.6.1 uses lower-case "ms" in its v1 CSV header.
  fs.writeSync(file,'Application,ProcessID,SwapChainAddress,msBetweenPresents\n');
  const fps=spawn(path.join(root,'win-metrics.exe'),['fps'],{cwd:root,windowsHide:true,
    env:{...process.env,MERIDIAN_PRESENTMON_CSV:csv,MERIDIAN_PRESENTMON_APP:''}});
  const closed=once(fps,'close');
  const lines=readline.createInterface({input:fps.stdout});
  const timeout=setTimeout(()=>fps.kill(),8000);
  try{
    let samples=0,reading=null;
    for await(const line of lines){
      const row=JSON.parse(line);
      if(samples++===0){
        assert.equal(row.fps,null);
        fs.writeSync(file,'game.exe,123,0x1,16.6667\n'.repeat(60));
      }else if(Number.isFinite(row.fps)){
        reading=row.fps;break;
      }
    }
    assert.ok(reading!==null&&Math.abs(reading-60)<0.1,'Live mixed-case CSV should produce 60 FPS');
  }finally{
    clearTimeout(timeout);lines.close();fps.kill();await closed;
    fs.closeSync(file);fs.rmSync(dir,{recursive:true,force:true});
  }
}

async function windows(){
  assert.equal(process.platform,'win32','Use --windows-read-only on Windows only');
  const helper=spawn(path.join(root,'win-audio.exe'),[],{cwd:root,windowsHide:true});
  const exit=once(helper,'close');
  let text='';helper.stdout.on('data',b=>text+=b);
  const kill=setTimeout(()=>helper.kill(),10000);
  try{
    helper.stdin.end('read\n');
    assert.equal((await exit)[0],0);
    for(const id of ids)assert.match(text,new RegExp('^'+id+'\\|(100|\\d{1,2}|-)\\|[01]\\r?$','m'));
  }finally{clearTimeout(kill)}
  const metrics=worker('metrics');
  const stop=setTimeout(()=>metrics.kill(),10000);
  try{
    let data='';
    for await(const buf of metrics.stdout){
      data+=buf;
      if(data.includes('\n')){
        const row=JSON.parse(data.split('\n')[0]);
        for(const k of ['cpu','ram'])assert.ok(Number.isFinite(row[k])&&row[k]>=0&&row[k]<=100);
        for(const k of ['gpu','down','up','cpuTemp','gpuTemp','battery'])assert.ok(row[k]===null||Number.isFinite(row[k]));
        break;
      }
    }
    assert.ok(data.includes('\n'));
  }finally{clearTimeout(stop);metrics.kill()}
  await fpsFixture();
  console.log('PASS read-only Windows endpoint discovery and native counters');
}
offline().then(()=>process.argv.includes('--windows-read-only')?windows():undefined).catch(e=>{console.error(e);process.exitCode=1});
