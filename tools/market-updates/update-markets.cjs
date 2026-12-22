'use strict';
// Optional local Meridian quote updater. Intraday quotes keep the provider's
// observation timestamps; daily fallback prices keep their session dates.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const args=process.argv.slice(2);
const rootArg=args.find(a=>!a.startsWith('--'));
if(args.includes('--help')){
  console.log('Usage: node update-markets.cjs [local directory] [--force]');
  process.exit(0);
}
if(args.some(a=>a.startsWith('--')&&a!=='--force')||args.filter(a=>!a.startsWith('--')).length>1||
  (!rootArg&&!process.env.APPDATA)){
  console.error('Select a local directory or run with Windows APPDATA set. See --help.');
  process.exit(2);
}
const root = path.resolve(rootArg || path.join(process.env.APPDATA, 'Meridian'));
const forceAll = args.includes('--force');
const marketFile = path.join(root, 'markets.json');
const log = path.join(root, 'markets-update.log');
const now = Date.now();
const DAY = 86400000;
const nowDate = new Date(now).toISOString().slice(0, 10);
const from = new Date(now - 100 * DAY).toISOString().slice(0, 10);
const gramsPerTroyOunce = 31.1034768;
let snapshot = {};

function num(value) {
  if (value === null || value === '' || value === undefined) return null;
  const n = Number(String(value).replaceAll(',', ''));
  return Number.isFinite(n) && n > 0 && n < 1e15 ? n : null;
}

function point(timestamp, value) {
  const price = num(value);
  return price !== null && Number.isSafeInteger(timestamp) && timestamp >= 946684800000 && timestamp <= Date.now()
    ? [timestamp, price] : null;
}

// Convert a date-only session close to UTC with the exchange's IANA timezone,
// including DST. The feed has daily prices, not exact trade timestamps.
function closeTime(date, zone, hour) {
  const nominal = Date.parse(date + 'T' + String(hour).padStart(2, '0') + ':00:00Z');
  const formatter = new Intl.DateTimeFormat('en-CA', {timeZone: zone, year:'numeric',
    month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'});
  let corrected = nominal;
  for (let i = 0; i < 2; i++) {
    const d = Object.fromEntries(formatter.formatToParts(corrected).map(p => [p.type, p.value]));
    const shown = Date.UTC(+d.year, +d.month - 1, +d.day, +d.hour, +d.minute, +d.second);
    corrected += nominal - shown;
  }
  return corrected;
}

async function request(url, text = false) {
  const response = await fetch(url, {signal: AbortSignal.timeout(12000),
    headers: {'User-Agent':'Meridian-market-updater/2.1.2', Accept: text ? 'text/plain' : 'application/json'}});
  if (!response.ok) throw Error('HTTP ' + response.status);
  return text ? response.text() : response.json();
}
function due(id, minutes) {
  return forceAll || !snapshot[id] || !(Date.parse(snapshot[id].checkedAt) > now - minutes * 60000);
}
function install(id, points, source, daily, volume = null, previousClose = null, sessionZone = null) {
  const valid = points.filter(Boolean);
  if (!valid.length) throw Error('No valid observations for ' + id);
  const old = snapshot[id];
  const merged = new Map();
  for (const p of Array.isArray(old?.points)?old.points:[]) {
    if (Array.isArray(p)&&point(p[0],p[1])&&p[0]>=now-365*DAY) merged.set(p[0],num(p[1]));
  }
  for (const p of valid) merged.set(...p);
  const sorted = [...merged].sort((a,b) => a[0]-b[0]);
  const older = new Map();
  const recent = [];
  // Keep full intraday detail for two weeks and daily samples thereafter.
  for (const p of sorted) {
    if (p[0] < now - 14 * DAY) older.set(new Date(p[0]).toISOString().slice(0,10),p);
    else recent.push(p);
  }
  const history = [...older.values(),...recent];
  const latest = history.at(-1);
  const newest = valid.reduce((t,p)=>Math.max(t,p[0]),0);
  const weekAgo = history.findLast(p => p[0] <= latest[0] - 7 * DAY)?.[1] ?? null;
  let previous = num(previousClose);
  if (sessionZone && previous === null) {
    const date = new Intl.DateTimeFormat('sv-SE',{timeZone:sessionZone,year:'numeric',month:'2-digit',day:'2-digit'});
    const latestDate = date.format(latest[0]);
    previous = history.findLast(p=>date.format(p[0])<latestDate)?.[1] ?? null;
  }
  if (previous === null) previous = daily ? history.at(-2)?.[1] ?? null : history.findLast(p => p[0] <= latest[0]-DAY)?.[1] ?? null;
  const keptNewer = newest<latest[0] && old;
  snapshot[id] = {points:history, previous:keptNewer?old.previous:previous, weekAgo,
    source:keptNewer?old.source:source, frequency:keptNewer?old.frequency:daily?'daily':'intraday',
    checkedAt:new Date(now).toISOString()};
  if (num(keptNewer?old.volume:volume) !== null) snapshot[id].volume = num(keptNewer?old.volume:volume);
  console.log(id, latest[1], new Date(latest[0]).toISOString());
}
async function attempt(label, callback) {
  try { await callback(); return true; } catch (error) {
    const message = new Date().toISOString() + ' ' + label + ': ' + error.message;
    console.error(message);
    await fs.appendFile(log, message + '\n').catch(()=>{});
    return false;
  }
}
async function fx(ids=['eur','usd','eurusd']) {
  const data = await request('https://api.frankfurter.dev/v1/' + from + '..' + nowDate + '?base=EUR&symbols=BRL,USD');
  const rates = Object.entries(data.rates || {}).map(([date,rate])=>[
    closeTime(date,'Europe/Berlin',16),num(rate.BRL),num(rate.USD)]);
  if(ids.includes('eur'))install('eur',rates.map(([t,b,u])=>point(t,b)),'Frankfurter ECB reference rates',true);
  if(ids.includes('usd'))install('usd',rates.map(([t,b,u])=>point(t,b && u ? b/u : null)),'Frankfurter ECB reference rates',true);
  if(ids.includes('eurusd'))install('eurusd',rates.map(([t,b,u])=>point(t,u)),'Frankfurter ECB reference rates',true);
}

const liveSymbols={
  eur:['EURBRL=X','BRL','CURRENCY'],usd:['USDBRL=X','BRL','CURRENCY'],eurusd:['EURUSD=X','USD','CURRENCY'],
  ibov:['^BVSP','BRL','INDEX'],dow:['^DJI','USD','INDEX'],stoxx:['^STOXX','EUR','INDEX'],ant:['ANT','USD','EQUITY']
};

async function marketChart(id) {
  const [symbol,currency,type]=liveSymbols[id];
  const old=snapshot[id];
  const backfill=old?.frequency!=='intraday' || typeof old.source!=='string' || !old.source.startsWith('Yahoo Finance') ||
    !Array.isArray(old.points)||!old.points.length||!(Date.parse(old.checkedAt)>now-2*DAY);
  const chartURL=s=>'https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(s)+'?interval=5m&range=';
  const matches=meta=>(meta?.symbol===symbol || id==='usd'&&meta?.symbol==='BRL=X') &&
    meta.currency===currency&&meta.instrumentType===type &&
    (id!=='ant'||/anthropic/i.test(meta.longName||meta.shortName||''));
  let url=chartURL(symbol);
  let data=await request(url+'1d');
  let result=data.chart?.result?.[0],meta=result?.meta;
  if(id==='usd'&&!matches(meta)){
    url=chartURL('BRL=X');
    data=await request(url+'1d');
    result=data.chart?.result?.[0];meta=result?.meta;
  }
  if(!matches(meta))throw Error('Unexpected instrument '+symbol);
  const quote=point(Number(meta.regularMarketTime)*1000,meta.regularMarketPrice);
  if(!quote)throw Error('No valid market quote for '+symbol);
  const series=[result];
  if(backfill){
    const history=await request(url+'5d').catch(()=>null);
    const chart=history?.chart?.result?.[0];
    if(matches(chart?.meta))series.unshift(chart);
  }
  const points=series.flatMap(chart=>{
    const timestamps=chart.timestamp||[],closes=chart.indicators?.quote?.[0]?.close||[];
    return timestamps.map((t,i)=>{
      const end=Number(t)*1000+5*60000;
      return end<=quote[0]?point(end,closes[i]):null;
    });
  });
  points.push(quote);
  const previous=meta.previousClose??meta.chartPreviousClose;
  const volume=id==='ant'?meta.regularMarketVolume:null;
  install(id,points,'Yahoo Finance '+symbol+' (market data may be delayed)',false,volume,previous,meta.exchangeTimezoneName);
}

async function fallbackFx(ids) {
  const pair={eur:'EURBRL',usd:'USDBRL',eurusd:'EURUSD'};
  const data=await request('https://economia.awesomeapi.com.br/json/last/EUR-BRL,USD-BRL,EUR-USD');
  for(const id of ids){
    const item=data[pair[id]],quote=point(Number(item?.timestamp)*1000,item?.bid);
    if(!quote)continue;
    const change=Number(item.varBid),previous=Number.isFinite(change)?quote[1]-change:null;
    install(id,[quote],'AwesomeAPI '+pair[id]+' bid',false,null,previous,'America/Sao_Paulo');
  }
}
async function bitcoin() {
  const base = 'https://api.exchange.coinbase.com/products/BTC-USD/';
  const [bars,quote] = await Promise.all([request(base+'candles?granularity=3600'),request(base+'ticker')]);
  const points = bars.map(b=>point((Number(b[0])+3600)*1000,b[4]));
  points.push(point(Date.parse(quote.time),quote.price));
  install('btc',points,'Coinbase Exchange BTC-USD spot',false);
}
async function gold() {
  const base = 'https://xaus.com/api/v1/';
  const [intraday,spot] = await Promise.all([request(base+'intraday?hours=24'),request(base+'spot?compact=1')]);
  const points = intraday.points.map(b=>point(+b.t*1000,num(b.p)?num(b.p)/gramsPerTroyOunce:null));
  if (!snapshot.gold || forceAll || new Date(now).getUTCMinutes()<12) {
    await attempt('gold daily history',async()=>{
      const history = await request(base+'history?days=90');
      points.push(...history.points.filter(b=>b.d<nowDate).map(b=>point(Date.parse(b.d+'T00:00:00Z'),num(b.c)?num(b.c)/gramsPerTroyOunce:null)));
    });
  }
  if (!spot.stale && num(spot.spot_usd_oz)) points.push(point(Date.parse(spot.price_as_of),num(spot.spot_usd_oz)/gramsPerTroyOunce));
  install('gold',points,'XAUS spot gold USD per gram',false);
}
async function ibov() {
  const points=[];
  for (const year of new Set([new Date(now-100*DAY).getUTCFullYear(),new Date(now).getUTCFullYear()])) {
    const payload=Buffer.from(JSON.stringify({language:'en-us',index:'IBOV',year})).toString('base64');
    const data = await request('https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetPortfolioDay/'+payload);
    for (const row of data.results) for (let month=1;month<=12;month++) {
      const day=+row.day, value=num(row['rateValue'+month]);
      if (!value || day>new Date(Date.UTC(year,month,0)).getUTCDate()) continue;
      const date=[year,month,day].map((n,i)=>i?String(n).padStart(2,'0'):String(n)).join('-');
      points.push(point(closeTime(date,'America/Sao_Paulo',17),value));
    }
  }
  install('ibov',points,'B3 Ibovespa historical index closes',true);
}
async function stoxx() {
  const text=await request('https://www.stoxx.com/document/Indices/Current/HistoricalData/h_3msxxp.txt',true);
  const points=text.split(/\r?\n/).map(line=>{
    const match = /^(\d{2})\.(\d{2})\.(\d{4});SXXP;([0-9.]+);/.exec(line);
    return match && point(closeTime(match[3]+'-'+match[2]+'-'+match[1],'Europe/Berlin',18),match[4]);
  });
  install('stoxx',points,'STOXX Europe 600 SXXP published three-month closes',true);
}
async function dow() {
  const data=await request('https://autario.com/api/v1/public/datasets/54c1f848-b3f5-48e0-b987-d988c270bc96/data?filter=date:gte:'+from+'&sort=date:desc&limit=200');
  install('dow',data.data.map(row=>point(closeTime(row.date,'America/New_York',16),row.value)),
    'FRED DJIA daily closes via Autario public API',true);
}
async function ant() {
  const data=await request('https://getmarkethistory.com/api/v1/bars/stocks/us/ANT/1d?format=json');
  const latest=data.bars.at(-1);
  install('ant',data.bars.map(b=>point(closeTime(b.timestamp.slice(0,10),'America/New_York',16),b.close)),
    'Market History US consolidated tape ANT daily closes',true,latest?.volume);
}
async function main() {
  await fs.mkdir(root,{recursive:true});
  try {
    const stat=await fs.lstat(marketFile);
    if(!stat.isFile()||stat.size>8*1024*1024)throw Error('Existing markets.json must be a regular file under 8 MiB.');
    const data=JSON.parse((await fs.readFile(marketFile,'utf8')).replace(/^\uFEFF/,''));
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Existing markets.json must contain an object.');
    snapshot=data;
  } catch(error) {
    if(error.code!=='ENOENT')throw error;
  }
  const failed=[];
  const dailyFallbacks={ibov,stoxx,dow,ant};
  const other=[['bitcoin',bitcoin,'btc'],['gold',gold,'gold']].filter(([, , id])=>due(id,9));
  await Promise.all([
    ...Object.keys(liveSymbols).filter(id=>due(id,9)).map(async id=>{
      if(!await attempt('Intraday '+id,()=>marketChart(id)))failed.push(id);
    }),
    ...other.map(([label,fn])=>attempt(label,fn))
  ]);
  const currencies=failed.filter(id=>['eur','usd','eurusd'].includes(id));
  if(currencies.length){
    await attempt('FX live fallback',()=>fallbackFx(currencies));
    const missing=currencies.filter(id=>snapshot[id]?.checkedAt!==new Date(now).toISOString()&&due(id,60));
    if(missing.length)await attempt('FX daily fallback',()=>fx(missing));
  }
  await Promise.all(failed.filter(id=>dailyFallbacks[id]&&due(id,60))
    .map(id=>attempt(id+' daily fallback',dailyFallbacks[id])));
  if (![...Object.keys(liveSymbols),'btc','gold'].some(id=>Array.isArray(snapshot[id]?.points)&&snapshot[id].points.length))
    throw Error('No market observations.');
  const encoded=JSON.stringify(snapshot);
  if(Buffer.byteLength(encoded,'utf8')>8*1024*1024)throw Error('Market snapshot exceeds the 8 MiB limit.');
  const temp=path.join(root,'markets-'+crypto.randomUUID()+'.tmp');
  try {
    await fs.writeFile(temp,encoded,'utf8');
    await fs.rename(temp,marketFile);
  } finally { await fs.rm(temp,{force:true}).catch(()=>{}); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
