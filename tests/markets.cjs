'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'../plugins/com.danieltostes.meridian.sdPlugin');
const box=fs.mkdtempSync(path.join(os.tmpdir(),'quartet-markets-'));
const marketFile=path.join(box,'quotes.json'),t=Date.now();
let requests=0;
global.fetch=()=>{requests++;throw Error('unexpected fetch')};
async function run(){
 const settings=path.join(root,'settings.cjs');
 require.cache[settings]={loaded:true,exports:{marketFile,marketNews:false,forecast:{zone:'Europe/Berlin'}}};
 const {getMarkets}=require(path.join(root,'feeds.cjs'));
 const {getSeries}=require(path.join(root,'intraday.cjs'));
 const {getNews}=require(path.join(root,'news.cjs'));
 assert.deepEqual(await getMarkets(),{});assert.deepEqual(await getNews('eur'),[]);
 const write=value=>fs.writeFileSync(marketFile,JSON.stringify(value));
 write({eur:{previous:5,weekAgo:4,points:[[t-60000,2],[t,6],[t-60000,5],[t-86400000,4],[t-3*86400000,3],[t,0],[t+3600000,40]]},
 gold:{points:[[t,120.14]]},ant:{volume:198,points:[[t-2000,5],[t,7]]}});
 const q=await getMarkets();
 assert.equal(q.eur.price,6);assert.equal(q.eur.week,50);assert.equal(q.gold.price,120.14);
 const d=await getSeries('eur');assert.equal(d.previous,5);assert.equal(d.low,4);assert.equal(d.high,6);
 assert.deepEqual((await getSeries('eur','15m')).points,[[t-60000,5],[t,6]]);
 assert.equal((await getSeries('eur','1w')).open,3);
 assert.equal((await getSeries('ant')).volume.unit,'shares');
 await assert.rejects(getSeries('gold'));await assert.rejects(getSeries('unknown'));
 write({usd:{points:Array.from({length:9000},(_,i)=>[t-9000000+i*1000,i===1401?8:i===4020?2:4])}});
 const big=await getSeries('usd');assert(big.points.length<=2000);
 assert.deepEqual([...new Set(big.points.map(p=>p[1]))],[4,8,2]);
 fs.writeFileSync(marketFile,'[broken]');assert.deepEqual(await getMarkets(),{});assert.equal(requests,0);
 console.log('PASS local quotes, charts, extrema and disabled network feeds');
}
run().finally(()=>fs.rmSync(box,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1});
