'use strict';
// Coordinates are decimal degrees, north and east positive. Times are Unix ms.
const RAD = Math.PI / 180;
const DAY = 86400000;
const HOUR = 3600000;
const wrap = lon => lon - 360 * Math.floor((lon + 180) / 360);
const {sin,cos,atan2,hypot} = Math;

// NOAA solar calculator / Meeus: apparent declination and equation of time.
// https://gml.noaa.gov/grad/solcalc/calcdetails.html
function sun(timeMs = Date.now()) {
  const d = timeMs / DAY;
  const T = (d - 10957.5) / 36525; // Julian centuries from J2000 noon UTC
  const L = (280.46646 + T * (36000.76983 + T * .0003032)) % 360 * RAD;
  const M = (357.52911 + T * (35999.05029 - T * .0001537)) * RAD;
  const e = .016708634 - T * (.000042037 + T * .0000001267);
  const c = (1.914602 - T * (.004817 + T * .000014)) * sin(M)
          + (.019993 - .000101 * T) * sin(2 * M) + .000289 * sin(3 * M);
  const node = (125.04 - 1934.136 * T) * RAD;
  const lambda = L + (c - .00569 - .00478 * sin(node)) * RAD;
  const obliquity = (23 + (26 + (21.448 - T * (46.815 + T * (.00059 - .001813 * T))) / 60) / 60
                    + .00256 * cos(node)) * RAD;
  const lat = Math.asin(sin(obliquity) * sin(lambda)) / RAD;
  const y = Math.tan(obliquity / 2) ** 2;
  const eq = y * sin(2 * L) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L)
           - .5 * y * y * sin(4 * L) - 1.25 * e * e * sin(2 * M);
  return {lat, lon:wrap(180 - 360 * (d - Math.floor(d)) - eq / RAD)};
}

const calendars = new Map();
const days = new Map();
// Search the actual local date instead of assuming 24 hours or a fixed UTC
// offset. This covers fractional zones, DST, and civil days starting at 01:00.
function civilDay(zone, ms) {
  let item = calendars.get(zone);
  if (!item) {
    const fmt = new Intl.DateTimeFormat('sv-SE', {
      timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit', calendar:'gregory'
    });
    item = {date:fmt.format};
    calendars.set(zone,item);
  }
  if (ms >= item.start && ms < item.end) return item;
  const today = item.date(ms);
  function boundary(lo,hi,target) {
    while (hi-lo>1) {
      const t = Math.floor((hi+lo)/2);
      if (item.date(t) <= target) lo = t;
      else hi = t;
    }
    return hi;
  }
  const earlier = Math.floor(ms)-2*DAY;
  let lo=earlier, hi=Math.floor(ms);
  while (hi-lo>1) {
    const t=Math.floor((hi+lo)/2);
    if(item.date(t)<today) lo=t;
    else hi=t;
  }
  item.start = hi;
  item.end = boundary(Math.floor(ms), Math.floor(ms)+2*DAY, today);
  return item;
}

function solarDay(lat, lon, timeZone, timeMs = Date.now()) {
  const {start,end} = civilDay(timeZone, timeMs);
  const key = lat + ',' + lon + ',' + start + ',' + end;
  if (days.has(key)) return {...days.get(key)};
  // Standard sea-level upper-limb sunrise including nominal refraction.
  const s = sin(lat*RAD), c = cos(lat*RAD), threshold = sin(-.8333*RAD);
  function altitude(t) {
    const pos = sun(t);
    return s*sin(pos.lat*RAD)+c*cos(pos.lat*RAD)*cos((lon-pos.lon)*RAD)-threshold;
  }
  const nodes=[start];
  for(let t=start+HOUR;t<end;t+=HOUR) nodes.push(t);
  nodes.push(end);
  // A near-polar day can have both crossings between two hourly samples.
  // Include local extrema so even these short daylight/dark intervals count.
  const samples=[start-HOUR,...nodes,end+HOUR];
  const values=samples.map(altitude);
  for(let i=1;i<samples.length-1;i++){
    const sign = values[i] > values[i-1] && values[i] >= values[i+1] ? 1 :
                 values[i] < values[i-1] && values[i] <= values[i+1] ? -1 : 0;
    if (!sign) continue;
    let left=samples[i-1],right=samples[i+1];
    for(let n=0;n<28;n++){
      const delta=(right-left)/3;
      if(sign*altitude(left+delta)<sign*altitude(right-delta))left+=delta;
      else right-=delta;
    }
    const t=Math.round((left+right)/2);
    if(t>start&&t<end)nodes.push(t);
  }
  nodes.sort((a,b)=>a-b);
  let rise=null,set=null,elapsed=0,from=start,light=altitude(start-1)>=0;
  for(const endpoint of nodes){
    const until=Math.min(endpoint,end-1);
    const next=altitude(until)>=0;
    if(light===next)continue;
    let lo=from-1,hi=until;
    while(hi-lo>1){
      const t=Math.floor((lo+hi)/2);
      if((altitude(t)>=0)===next)hi=t;
      else lo=t;
    }
    if(next)rise??=hi;
    else {set??=hi;elapsed+=hi-from}
    from=hi;
    light=next;
  }
  if(light)elapsed+=end-from;
  const result={rise,set,hours:elapsed/HOUR};
  if(days.size>=512)days.delete(days.keys().next().value);
  days.set(key,result);
  return {...result};
}


module.exports={sun,solarDay};
