'use strict';
// Node 24, offline. No GUI, event injection into Stream Deck, audio playback or personal settings.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{compileFunction}=require('node:vm');
const {EventEmitter}=require('node:events');
const dir=id=>path.resolve(__dirname,'../plugins/com.danieltostes.'+id+'.sdPlugin');
const load=(id,file)=>require(path.join(dir(id),file));
const dummy=[];
function isolated(id,file,platform) {
 const location=path.join(dir(id),file),real=createRequire(location);
 const spawn=(bin,args,options)=>{
   const child=new EventEmitter();
   child.stdin=new (require('node:stream').PassThrough)();
   child.unref=()=>{};
   child.stdin.on('finish',()=>child.emit('close',0));
   dummy.push({bin,args,options});
   return child;
 };
 const proxy=n=>n==='node:child_process'?{spawn}:real(n);
 const mod={exports:{}};
 const proc={platform,pid:process.pid,env:{LOCALAPPDATA:path.join(os.homedir(),'Local'),SystemRoot:'C:/Windows'}};
 compileFunction(fs.readFileSync(location,'utf8'),['require','process','__dirname','module'])(proxy,proc,dir(id),mod);
 return mod.exports;
}
function png(x) {assert.equal(Buffer.from(x,'base64').toString('hex',0,8),'89504e470d0a1a0a')}
async function run(){
 const sandbox=process.env.CREATIVE_SCRATCH;
 assert.equal(os.homedir(),sandbox);
 const music=load('afterglow','music.cjs'),art=load('prism','art.cjs');
 const studio=new art.Studio(),map=load('atlas','map.cjs');
 for(const platform of ['darwin','win32']){
   const windows=platform==='win32';
   const ag=isolated('afterglow','mac.cjs',platform),pr=isolated('prism','mac.cjs',platform);
   const sound=ag.createDevices(()=>{});
   const state=music.restore();state.scene=2;
   assert(ag.save(state));assert.deepEqual(ag.load(),state);
   assert(pr.save(studio.data()));assert.deepEqual(pr.load(),studio.data());
   sound.sound({type:'hit',voices:[[4,61,.8]],level:.5});
   sound.toggle();sound.stage({type:'state',scene:2});sound.close();
   const proof=new pr.Proof(()=>{});
   proof.open();proof.frame({title:'test',png:'test'});proof.close();
   pr.reveal('some folder/test.png');
   for(const name of ['Synth','Stage','Proof']){
     const {bin}=dummy.shift();
     assert.equal(path.basename(bin),name+(windows?'.exe':''));
     const bytes=fs.readFileSync(bin);
     if(windows)assert.equal(bytes.toString('ascii',bytes.readUInt32LE(60),bytes.readUInt32LE(60)+4),'PE\0\0');
     else assert.equal(bytes.readUInt32LE(0),0xfeedfacf);
   }
   assert.equal(path.basename(dummy.shift().bin),windows?'explorer.exe':'open');
   const {Atlas}=isolated('atlas','atlas.cjs',platform);
   const atlas=new Atlas(1782028800000);
   const url=new URL(atlas.knob(0,0,true));
   assert.equal(url.host,windows?'www.google.com':'maps.apple.com');
   for(const kind of ['earth','route']){
     atlas.press(kind,0,false,1782028800000);
     const tiles=map.atlas(atlas.snapshot(1782028800000));
     assert.equal(tiles.length,32);tiles.forEach(png);
   }
 }
 for(const city of load('afterglow','panorama.json')){
   assert.equal(city.length,32);
   for(const panel of city){assert.equal(panel.length,4);panel.forEach(png)}
 }
 const render=load('prism','render.cjs');await render.init();
 const frames=new render.Frames();
 frames.draw(studio).images.forEach(png);
 for(let slot=0;slot<32;slot+=8){
   studio.grid=true;studio.key('tile',slot);studio.proof=true;studio.key('tile',10);
   const result=frames.draw(studio);result.images.forEach(png);png(result.preview.png);
 }
 const printer=load('prism','export.cjs');
 const {image,source}=await printer.run(studio.item,2,false);
 assert.equal(path.dirname(image),path.join(sandbox,'Pictures','Prism'));
 png(fs.readFileSync(image));assert.match(fs.readFileSync(source,'utf8'),/^<svg/);
 const gif=await printer.run(studio.item,3,true);
 assert.match(fs.readFileSync(gif.image).toString('ascii',0,6),/^GIF8[79]a/);
 console.log('PASS macOS + Windows helper routing and settings, Atlas, panoramas, proof frames, PNG/SVG/GIF');
}
if(!process.env.CREATIVE_SCRATCH){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'creative-'));
 try{execFileSync(process.execPath,[__filename],{env:{...process.env,CREATIVE_SCRATCH:root,HOME:root,USERPROFILE:root},stdio:'inherit'})}
 finally{fs.rmSync(root,{recursive:true,force:true})}
}else run().catch(e=>{console.error(e);process.exitCode=1});
