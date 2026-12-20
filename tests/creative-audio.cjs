'use strict';
// Render a short synthetic score to disk and compare both engines without playing it.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../plugins/com.danieltostes.afterglow.sdPlugin');
const win=path.join(root,'windows/Synth.exe'),mac=path.join(root,'Synth');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'quartet-audio-'));
const events=[];
for(let scene=0;scene<3;scene++){
 for(let i=0;i<5;i++)events.push({type:'hit',voices:[[i,[36,45,43,78,67][i],.8]],scene,at:.1+scene*1.6+i*.24,level:.58,space:.46});
 events.push({type:'stop',at:1.47+scene*1.6});
}
const input=events.map(x=>JSON.stringify(x)).join('\n')+'\n';
function run(name,bin,argv){
 const file=path.join(temp,name+'.wav');
 execFileSync(bin,[...argv,'--wav',file,'5'],{input,windowsHide:true,timeout:15000});
 const data=fs.readFileSync(file);
 assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.readUInt32LE(24),48000);
 assert.equal(data.readUInt16LE(22),2);assert.equal(data.readUInt16LE(34),16);
 assert.equal(data.length,44+48000*5*4);
 const pcm=new Int16Array(data.buffer,data.byteOffset+44,48000*5*2);
 assert(pcm.subarray(0,9600).every(v=>v===0));
 assert(pcm.subarray(-9600).every(v=>v===0));
 for(const hit of events.filter(e=>e.type==='hit')){
    const i=Math.round(hit.at*96000);
    assert(pcm.subarray(i,i+9600).some(v=>Math.abs(v)>350));
 }
 assert(pcm.some((v,i)=>i%2===0&&v!==pcm[i+1]));
 console.log('PASS',name,'48 kHz stereo WAV, 3 scenes, 5 instruments, timed starts and stops');
 return pcm;
}
try{
 let a,b;
 if(process.platform==='darwin'&&process.arch==='arm64')a=run('macOS',mac,[]);
 if(process.platform==='win32')b=run('Windows',win,[]);
 else if(process.argv[2]){
   const config=path.join(temp,'test.runtimeconfig.json');
   fs.writeFileSync(config,JSON.stringify({runtimeOptions:{tfm:'net8.0',framework:{name:'Microsoft.NETCore.App',version:'8.0.0'}}}));
   b=run('Windows',process.argv[2],['exec','--runtimeconfig',config,win]);
 }
 if(a&&b){
   let max=0;
   for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-b[i]));
   assert(max<=2,'PCM deviation '+max);console.log('PASS Mac/Windows PCM peak difference',max);
 }
 if(!a&&!b)console.log('SKIP supply path to .NET 8 host for cross-platform testing');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
