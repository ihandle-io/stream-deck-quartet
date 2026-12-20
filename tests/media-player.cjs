'use strict';
// Offline transport fixtures. No helper runs, no keyboard input, no IPC.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:wait}=require('node:timers/promises');
const root=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const create=require(path.join(root,'media-player.cjs'));
const empty={player:'',title:'',artist:'',playing:null,repeat:null};
const artist='João Édua',title='Hérisson 🎻';
async function fixture(platform){
  let changes=0;
  const queue=[],log=[];
  const helper=platform==='darwin'?'media-mac-player':'media-win-player.exe';
  assert.ok(fs.statSync(path.join(root,helper)).size>4096);
  const media=create({platform,interval:28,changed(...args){assert.equal(args.length,0);changes++},debug:text=>log.push(text),
    launch(file,args,options,reply){
      assert.equal(file,path.join(root,helper));
      assert.equal(!!options.shell,false);assert.equal(options.windowsHide,true);
      assert.ok(['previous','next','playpause','repeat','status','info'].includes(args[0]));
      if(platform==='darwin')assert.ok(args.length===1||['Spotify','Music','System'].includes(args[1]));
      else assert.equal(args.length,1);
      const call={args,killed:false,reply:packet=>reply(null,JSON.stringify(packet)),fail:()=>reply(Error('failed: '+title),'')};
      queue.push(call);
      return {kill(){call.killed=true}};
    }});
  const reply=(action,payload)=>{
    const request=queue.shift();assert.ok(request,'Missing command '+action);assert.equal(request.args[0],action);
    request.reply(payload);
  };
  assert.equal(await media.press('next'),false);
  media.start();media.start();await wait(45);
  assert.equal(queue.length,0);assert.deepEqual(media.snapshot(),empty);
  assert.equal(await media.press('launch'),false);assert.equal(queue.length,0);
  const song={playing:true,repeat:'off',player:platform==='darwin'?'Music':'Spotify',title,artist};
  const info=media.press('info');
  assert.deepEqual(media.snapshot(),empty);
  reply('info',{...song,playing:false});assert.ok(await info);
  await wait(60);assert.equal(queue.length,1);reply('status',{...song,playing:false});
  assert.equal(media.snapshot().playing,false);
  const again=media.press('info');reply('info',{...song,playing:false});assert.ok(await again);
  const first=media.press('playpause');
  assert.equal(media.snapshot().playing,false);
  reply('playpause',song);
  assert.ok(await first);assert.deepEqual(media.snapshot(),song);
  const snapshot=media.snapshot();snapshot.artist='unrelated';assert.equal(media.snapshot().artist,artist);
  const prev=media.press('previous'),next=media.press('next');
  assert.equal(queue.length,1);
  reply('previous',{...song,title:'prior'});assert.equal(queue.length,1);
  reply('next',song);assert.ok(await prev);assert.ok(await next);
  for(const mode of ['all','one','off']){
    const job=media.press('repeat');
    reply('repeat',{...song,repeat:mode});assert.ok(await job);
    assert.equal(media.snapshot().repeat,mode);
  }
  const n=changes;
  await wait(70);assert.equal(queue.length,1);
  reply('status',song);assert.equal(changes,n,'identical polls must not repaint');
  await wait(70);reply('status',{...song,playing:false});assert.equal(media.snapshot().playing,false);
  const noRepeat=media.press('repeat');
  reply('repeat',{notice:'No repeat',playing:'unknown',repeat:'invalid',title:'  A\n song  '});
  assert.equal(await noRepeat,false);assert.deepEqual(media.snapshot(),{...empty,title:'A song',notice:'No repeat'});
  const fallback=media.press('previous');
  reply('previous',{player:platform==='darwin'?'System':'Windows',notice:'Media key'});
  assert.ok(await fallback);assert.equal(media.snapshot().playing,null);
  await wait(50);assert.equal(queue.length,0);
  const failure=media.press('next');queue.shift().fail();assert.equal(await failure,false);
  assert.ok(log.length);assert.ok(!log.join('').includes(title),'No metadata in logs');
  const pending=media.press('previous'),pending2=media.press('next'),stale=queue.shift();
  media.stop();media.stop();
  assert.ok(stale.killed);assert.equal(await pending,false);assert.equal(await pending2,false);
  media.start();stale.reply(song);await wait(60);
  assert.deepEqual(media.snapshot(),empty);assert.equal(queue.length,0);
  const retry=media.press('next');reply('next',song);assert.ok(await retry);
  media.stop();await wait(60);assert.equal(queue.length,0);assert.deepEqual(media.snapshot(),empty);
  console.log('PASS',platform,'• explicit control, app state, repeat, sequencing, fallback, cancellation, privacy');
}
(async()=>{for(const host of ['darwin','win32'])await fixture(host)})().catch(e=>{console.error(e);process.exitCode=1});
