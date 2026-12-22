'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

const updater=path.resolve(__dirname,'../tools/market-updates/update-markets.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'quartet-market-'));
const file=path.join(root,'markets.json'),mock=path.join(root,'fetch.cjs');
const now=Date.UTC(2026,11,22,12,30),day=86400000;

function mockProvider(){
  const now=Number(process.env.MARKET_TEST_TIME),seconds=Math.floor(now/1000),mode=process.env.MARKET_TEST_MODE;
  Date.now=()=>now;
  const instruments={
    'EURBRL=X':['BRL','CURRENCY',6.12],'USDBRL=X':['BRL','CURRENCY',5.7],'BRL=X':['BRL','CURRENCY',5.7],
    'EURUSD=X':['USD','CURRENCY',1.07],'^BVSP':['BRL','INDEX',130000],'^DJI':['USD','INDEX',48000],
    '^STOXX':['EUR','INDEX',640],ANT:['USD','EQUITY',150]
  };
  const response=value=>({ok:true,json:async()=>value,text:async()=>String(value)});
  const failed=()=>({ok:false,status:429});
  global.fetch=async input=>{
    const url=new URL(input);
    if(mode==='no-network')throw Error('No requests should be made between refresh intervals');
    if(url.hostname==='query1.finance.yahoo.com'){
      const symbol=decodeURIComponent(url.pathname.split('/').at(-1));
      if(mode==='fallback'&&['EURBRL=X','EURUSD=X','ANT'].includes(symbol))return failed();
      const [currency,type,price]=instruments[symbol]||[];
      assertSymbol(currency,symbol);
      const t=seconds-120;
      const backfill=url.searchParams.get('range')==='5d';
      const meta={symbol: symbol==='USDBRL=X'?'BRL=X':symbol,currency,instrumentType:type,regularMarketTime:t,
        regularMarketPrice:price,previousClose:price*.99,exchangeTimezoneName:'UTC',
        longName:symbol==='ANT'?'Anthropic, PBC':symbol,regularMarketVolume:123456};
      return response({chart:{result:[{meta,timestamp:backfill?[t-4*86400,t-600,t-300,t]:[t-600,t-300,t],
        indicators:{quote:[{close:backfill?[price*.95,price*.98,price*.99,price*2]:[price*.98,price*.99,price*2]}]}}]}});
    }
    if(url.hostname==='economia.awesomeapi.com.br')return response({EURBRL:{timestamp:String(seconds-3600),bid:'5.99',varBid:'0.01'}});
    if(url.hostname==='api.frankfurter.dev')return response({rates:{'2026-12-21':{BRL:6,USD:1.06}}});
    if(url.hostname==='api.exchange.coinbase.com')return response(url.pathname.endsWith('candles')?
      [[seconds-7200,0,0,0,45000,0]]:{time:new Date(now-60000).toISOString(),price:'45500'});
    if(url.hostname==='xaus.com'){
      if(url.pathname.endsWith('/intraday'))return response({points:[{t:seconds-600,p:3100}]});
      if(url.pathname.endsWith('/spot'))return response({stale:false,price_as_of:new Date(now-60000).toISOString(),spot_usd_oz:3110});
      if(url.pathname.endsWith('/history'))return response({points:[{d:'2026-12-21',c:3080}]});
    }
    if(url.hostname==='getmarkethistory.com')return response({bars:[{timestamp:'2026-12-21T00:00:00Z',close:149,volume:1000}]});
    throw Error('Unexpected provider '+url.hostname+url.pathname);
  };
  function assertSymbol(value,symbol){if(!value)throw Error('Unknown mock instrument '+symbol)}
}

fs.writeFileSync(mock,`(${mockProvider.toString()})();\n`);

function run(time,mode,force=true){
  return spawnSync(process.execPath,['--require',mock,updater,root,...(force?['--force']:[])],{
    env:{...process.env,MARKET_TEST_TIME:String(time),MARKET_TEST_MODE:mode},encoding:'utf8',timeout:20000
  });
}

try{
  // Start with a daily snapshot, including duplicate old-day samples.
  const old=now-20*day;
  fs.writeFileSync(file,JSON.stringify({eur:{points:[[now-366*day,3],[old,5],[old+60000,5.1]],frequency:'daily'}}));
  let result=run(now,'normal');
  assert.equal(result.status,0,result.stderr);
  let snapshot=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.deepEqual(Object.keys(snapshot).sort(),['ant','btc','dow','eur','eurusd','gold','ibov','stoxx','usd']);
  const euro=snapshot.eur,quoteTime=now-120000;
  assert.deepEqual(euro.points.at(-1),[quoteTime,6.12]);
  assert.equal(euro.previous,6.12*.99);
  assert.ok(euro.points.length>=4,'Backfilled chart');
  assert.ok(!euro.points.some(p=>p[0]>quoteTime||p[0]===old||p[0]===now-366*day));
  assert.ok(euro.points.some(p=>p[0]===old+60000));
  assert.equal(snapshot.usd.points.at(-1)[1],5.7,'USD/BRL alias');
  assert.equal(snapshot.ant.volume,123456);
  assert.ok(Math.abs(snapshot.gold.points.at(-1)[1]-3110/31.1034768)<1e-9,'Gold uses USD per gram');

  result=run(now+2*60000,'no-network',false);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,'');
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).eur.checkedAt,euro.checkedAt);

  // Fail three requests. Older fallback observations must preserve the live price and its timestamp.
  result=run(now+10*60000,'fallback');
  assert.equal(result.status,0,result.stderr);
  snapshot=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.deepEqual(snapshot.eur.points.at(-1),[quoteTime,6.12]);
  assert.equal(snapshot.eur.previous,euro.previous);
  assert.equal(snapshot.eur.source,euro.source);
  assert.deepEqual(snapshot.eurusd.points.at(-1),[quoteTime,1.07]);
  assert.deepEqual(snapshot.ant.points.at(-1),[quoteTime,150]);
  assert.ok(snapshot.stoxx.points.at(-1)[0]>quoteTime);

  // Never overwrite a malformed existing snapshot.
  fs.writeFileSync(file,'{broken');
  result=run(now,'normal');
  assert.notEqual(result.status,0);
  assert.equal(fs.readFileSync(file,'utf8'),'{broken');
  console.log('PASS optional market updater, actual timestamps, intraday history, fallbacks, retention and refresh intervals');
}finally{
  for(const name of fs.readdirSync(root))fs.unlinkSync(path.join(root,name));
  fs.rmdirSync(root);
}
