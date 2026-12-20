'use strict';
// Personal, on-demand reader. The caller caches each symbol, ideally for >= 15 min.
// One request to a fixed RSS host, no redirects and no article-body fetches.
const topics = {
  eur: ['("euro hoje" OR "euro fecha" OR "euro comercial" OR "euro encerra") site:com.br',
    /\beuro\b.*(?:R\$|\breal\b|\breais\b|hoje|comercial)|\bEUR\/BRL\b/i],
  usd: ['("dólar hoje" OR "cotação do dólar" OR "dólar fecha" OR "dólar recua" OR "dólar cai" OR "dólar sobe") site:com.br',
    /\bUSD\/BRL\b|\bd[oó]lar\b.*(?:R\$|\breal\b|\breais\b|hoje|comercial)|(?:ao|ante o|frente ao) real.*\bd[oó]lar\b/i],
  ibov: ['(Ibovespa OR IBOV) bolsa', /\b(?:Ibovespa|IBOV)\b/i],
  btc: ['"bitcoin" price (markets OR drops OR rises OR falls OR "Wall Street" OR crypto)', /\b(?:Bitcoin|BTC)\b/i],
  dow: ['(Dow OR "Dow Jones") (Nasdaq OR "S&P 500") stocks', /\b(?:Dow|DJIA)\b(?! Jones (?:Developed|Emerging|Global|Islamic|U\.S\.))/i],
  eurusd: ['"EUR/USD"', /\bEUR\s*\/?\s*USD\b|\beuro\b.*\bdollar\b|\bdollar\b.*\beuro\b/i],
  stoxx: ['"STOXX 600" European stocks', /\b(?:STOXX (?:Europe )?600|European (?:stocks|shares|equities|markets))\b/i],
  gold: ['"gold prices" (gold OR bullion) dollar', /\b(?:gold|bullion|XAU\/USD)\b/i],
  ant: ['"Anthropic" (ANT OR stock OR shares OR Nasdaq)', /\bAnthropic\b(?=.*\b(?:ANT|Nasdaq|stock|shares?|market|IPO|valuation|investors?|earnings|rally|trading)\b)|\b(?:ANT|Nasdaq|stock|shares?|IPO|investors?|valuation)\b.*\bAnthropic\b/i]
};
const hosts = ('reuters.com apnews.com bloomberg.com wsj.com ft.com cnbc.com bbc.com cnn.com '+
  'finance.yahoo.com nasdaq.com barrons.com investors.com investopedia.com marketwatch.com fortune.com '+
  'tradingview.com investing.com fxstreet.com theglobeandmail.com marketscreener.com euronews.com cnbctv18.com '+
  'businesstimes.com.sg seekingalpha.com kitco.com coindesk.com forbes.com abcnews.com cbsnews.com '+
  'globo.com ebc.com.br cnnbrasil.com.br estadao.com.br uol.com.br infomoney.com.br '+
  'clicrbs.com.br brasil61.com jovempan.com.br moneytimes.com.br b3.com.br seudinheiro.com '+
  'remessaonline.com.br istoedinheiro.com.br exame.com timesbrasil.com.br').split(' ');
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
function clean(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(_,code)=>{
    if(code[0]!=='#')return entities[code.toLowerCase()]||'';
    const n=code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):Number(code.slice(1));
    return Number.isInteger(n)&&n>=32&&n<=0x10ffff?String.fromCodePoint(n):' ';
  }).replace(/[<>\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim();
}
function parse(xml,match){
  const found=[],now=Date.now();
  for(const [,item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const url=item.match(/<link>([^<]+)<\/link>/)?.[1];
    // Do not accept an arbitrary feed URL, encoded separators or query strings.
    if(!url||!/^https:\/\/news\.google\.com\/rss\/articles\/[A-Za-z0-9_-]{20,3000}(?:\?oc=5)?$/.test(url))continue;
    const time=Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]);
    if(!Number.isFinite(time)||time>now+60000||time<now-5*86400000)continue;
    const publisher=item.match(/<source url="https?:\/\/([a-z0-9.-]+)\/?">([^<]+)<\/source>/i);
    if(!publisher||!hosts.some(h=>publisher[1]===h||publisher[1].endsWith('.'+h)))continue;
    const original=clean(publisher[2]);
    const raw=clean(item.match(/<title>([^<]+)<\/title>/)?.[1]||'');
    const suffix=' - '+original;
    const title=raw.endsWith(suffix)?raw.slice(0,-suffix.length):raw;
    if(!original||title.length<16||title.length>260||!match.test(title))continue;
    if(/seasonal returns|Robinhood Token|sponsored|must.buy|\bbuys?\b|why you should|is it time to|price prediction|\bETFs?\b|gold in (?:India|Dubai)|aim for a million|vs\.? the S&P|solana|cardano|MSTR|Strategy says/i.test(title))continue;
    const source=original.startsWith('Investing.com')?'Investing.com':original;
    found.push({title,source,time,url});
  }
  found.sort((a,b)=>b.time-a.time);
  const items=[],seen=new Set(),sources=new Map();
  for(const news of found) {
    const key=news.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
    const count=sources.get(news.source)||0;
    if(seen.has(key)||count>=2||items.some(x=>x.url===news.url))continue;
    seen.add(key);sources.set(news.source,count+1);items.push(news);
    if(items.length===5)break;
  }
  return items;
}
async function getNews(id) {
  if(!require('./settings.cjs').marketNews)return [];
  if(typeof id!=='string'||!Object.hasOwn(topics,id))throw new RangeError('Unknown market');
  const [query,match]=topics[id], br=['eur','usd','ibov'].includes(id);
  const params=new URLSearchParams({q:query+' when:5d',hl:br?'pt-BR':'en-US',gl:br?'BR':'US',ceid:br?'BR:pt-419':'US:en'});
  const request=await fetch('https://news.google.com/rss/search?'+params,{
    headers:{Accept:'application/rss+xml, application/xml', 'User-Agent':'Meridian/1.3 (Stream Deck)'},
    signal:AbortSignal.timeout(4500), redirect:'error'
  });
  if(!request.ok){await request.body?.cancel();throw new Error('News HTTP '+request.status)}
  const chunks=[];let total=0;
  for await(const bytes of request.body) {
    if((total+=bytes.length)>1200000)throw new Error('Feed exceeds size limit');
    chunks.push(bytes);
  }
  const xml=Buffer.concat(chunks).toString('utf8');
  if(!xml.includes('<rss ')||!xml.includes('</rss>'))throw new Error('Invalid news feed');
  return parse(xml,match);
}
module.exports={getNews};
