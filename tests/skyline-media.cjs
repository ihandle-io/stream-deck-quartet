'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const root=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
require.cache[path.join(root,'settings.cjs')]={loaded:true,exports:{forecast:{label:'Berlin',zone:'Europe/Berlin'}}};
const clock=require(path.join(root,'clock-mode.cjs'));
const {audio}=require(path.join(root,'faces.cjs'));
const {Scene}=require(path.join(root,'clock-scene.cjs'));
const now=Date.parse('2026-09-28T22:42:12Z');
const frame=m=>new Scene().frame(2,now,now,undefined,m);
const base=frame(),still=frame({playing:false,repeat:'off'}),playing=frame({playing:true,repeat:'one'});
const diff=(a,b)=>a.flatMap((v,i)=>v===b[i]?[]:[i+9]);
assert.deepEqual(diff(base,still),[29,30,31,32,33]);
assert.deepEqual(diff(still,playing),[29,31,33]);
const calls=[],navigation=[],outputs=new Map(),warnings=[];
let running=false;
const player=({changed})=>({
 start(){running=true},stop(){running=false},
 press(action){assert(running);calls.push(action);changed()},
 snapshot(){return {title:'Sample',artist:'Demo',repeat:'all',playing:true,player:'Test'}}
});
const app=clock({mediaFactory:player,skyFeed:null,send:(e,key,p)=>outputs.set(key,p.image),
 switchProfile:(d,p)=>navigation.push(p),debug:s=>{if(s.includes('render '))warnings.push(s)}});
async function run(){
 for(const id of ['berlin','spcity','nyc']){
  const device='deck',event=(n,event)=>app.handle({device,action:'test.chart',event,context:n,
   payload:{coordinates:{column:n%9,row:Math.floor(n/9)}}});
  const tap=n=>{event(n,'keyDown');event(n,'keyUp')};
  app.open(device,id);outputs.clear();calls.length=0;navigation.length=0;
  for(let i=0;i<36;i++)event(i,'willAppear');
  for(let i=0;i<30&&outputs.size<36;i++)await sleep(35);
  assert.equal(outputs.size,36);assert.equal(running,false);assert.deepEqual(calls,[]);
  const original=app.panel(device,audio[2]);
  tap(29);await sleep(80);
  assert.notEqual(app.panel(device,audio[2]),original);
  tap(29);await sleep(80);assert(!running);assert.equal(app.panel(device,audio[2]),original);
  for(let i=30;i<=33;i++)tap(i);
  assert.deepEqual(calls,['info','previous','playpause','next','repeat']);
  assert.equal(navigation.length,0);assert(running);
  app.interact(device,audio[1],'dialRotate',{ticks:1});assert(!running);
  tap(29);tap(0);assert.deepEqual(navigation,[{}]);
  for(let i=0;i<36;i++)event(i,'willDisappear');
  assert(!app.owns(device));assert(!running);
 }
 app.shutdown();assert.deepEqual(warnings,[]);
 console.log('PASS skyline icons, transport, dial strip, privacy, exit · 3 cities');
}
run().catch(e=>{console.error(e);process.exitCode=1});
