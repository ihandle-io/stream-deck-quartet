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

function xyz({lat,lon}){
  const phi=lat*RAD,lambda=lon*RAD;
  return [cos(phi)*cos(lambda),cos(phi)*sin(lambda),sin(phi)];
}
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
const dot=([a,b,c],[d,e,f])=>a*d+b*e+c*f;
const unit=v=>{const len=hypot(...v);return v.map(x=>x/len)};
function distance(a,b){
  const u=xyz(a),v=xyz(b);
  return 6371.0088*atan2(hypot(...cross(u,v)),dot(u,v));
}

function route(a,b){
  const u=xyz(a),v=xyz(b);
  const normal=cross(u,v),length=hypot(...normal);
  const angle=atan2(length,dot(u,v));
  const start={lat:a.lat,lon:a.lon};
  if(angle<1e-12)return [start,{lat:b.lat,lon:a.lon+wrap(b.lon-a.lon)}];
  // Exact antipodes admit infinitely many great circles. Pick a stable tangent
  // with an eastward component, including for a starting point at either pole.
  const tangent=length<1e-12?[-sin(a.lon*RAD),cos(a.lon*RAD),0]:unit(cross(normal,u));
  const count=Math.max(32,Math.ceil(angle/RAD*2));
  const path=[start];
  let prev=a.lon;
  for(let i=1;i<=count;i++){
    const theta=i*angle/count;
    const [x,y,z]=u.map((e,j)=>e*cos(theta)+tangent[j]*sin(theta));
    const lat=i===count?b.lat:atan2(z,hypot(x,y))/RAD;
    const lon=i===count?b.lon:atan2(y,x)/RAD;
    prev+=wrap(lon-prev); // continuous longitude, e.g. 179, 180, 181
    path.push({lat,lon:prev});
  }
  return path;
}

// City centres. Use IANA time zones so DST and half/quarter hours follow ICU.
const cities=[
  ['Berlin',52.5200,13.4050,'Europe/Berlin'],
  ['São Paulo',-23.5505,-46.6333,'America/Sao_Paulo'],
  ['New York',40.7128,-74.0060,'America/New_York'],
  // Europe
  ['Reykjavík',64.1466,-21.9426,'Atlantic/Reykjavik'],
  ['Tromsø',69.6492,18.9553,'Europe/Oslo'],
  ['Oslo',59.9139,10.7522,'Europe/Oslo'],
  ['Stockholm',59.3293,18.0686,'Europe/Stockholm'],
  ['Helsinki',60.1699,24.9384,'Europe/Helsinki'],
  ['Copenhagen',55.6761,12.5683,'Europe/Copenhagen'],
  ['Dublin',53.3498,-6.2603,'Europe/Dublin'],
  ['London',51.5074,-.1278,'Europe/London'],
  ['Amsterdam',52.3676,4.9041,'Europe/Amsterdam'],
  ['Paris',48.8566,2.3522,'Europe/Paris'],
  ['Lisbon',38.7223,-9.1393,'Europe/Lisbon'],
  ['Madrid',40.4168,-3.7038,'Europe/Madrid'],
  ['Barcelona',41.3874,2.1686,'Europe/Madrid'],
  ['Zurich',47.3769,8.5417,'Europe/Zurich'],
  ['Rome',41.9028,12.4964,'Europe/Rome'],
  ['Vienna',48.2082,16.3738,'Europe/Vienna'],
  ['Prague',50.0755,14.4378,'Europe/Prague'],
  ['Warsaw',52.2297,21.0122,'Europe/Warsaw'],
  ['Kyiv',50.4501,30.5234,'Europe/Kyiv'],
  ['Moscow',55.7558,37.6173,'Europe/Moscow'],
  ['Athens',37.9838,23.7275,'Europe/Athens'],
  ['Istanbul',41.0082,28.9784,'Europe/Istanbul'],
  // Africa and the Indian Ocean
  ['Casablanca',33.5731,-7.5898,'Africa/Casablanca'],
  ['Dakar',14.7167,-17.4677,'Africa/Dakar'],
  ['Accra',5.6037,-.1870,'Africa/Accra'],
  ['Lagos',6.5244,3.3792,'Africa/Lagos'],
  ['Kinshasa',-4.4419,15.2663,'Africa/Kinshasa'],
  ['Tunis',36.8065,10.1815,'Africa/Tunis'],
  ['Cairo',30.0444,31.2357,'Africa/Cairo'],
  ['Addis Ababa',8.9806,38.7578,'Africa/Addis_Ababa'],
  ['Nairobi',-1.2921,36.8219,'Africa/Nairobi'],
  ['Kigali',-1.9441,30.0619,'Africa/Kigali'],
  ['Johannesburg',-26.2041,28.0473,'Africa/Johannesburg'],
  ['Cape Town',-33.9249,18.4241,'Africa/Johannesburg'],
  ['Port Louis',-20.1609,57.5012,'Indian/Mauritius'],
  // West, central and south Asia
  ['Beirut',33.8938,35.5018,'Asia/Beirut'],
  ['Riyadh',24.7136,46.6753,'Asia/Riyadh'],
  ['Doha',25.2854,51.5310,'Asia/Qatar'],
  ['Dubai',25.2048,55.2708,'Asia/Dubai'],
  ['Tehran',35.6892,51.3890,'Asia/Tehran'],
  ['Baku',40.4093,49.8671,'Asia/Baku'],
  ['Tashkent',41.2995,69.2401,'Asia/Tashkent'],
  ['Almaty',43.2389,76.8897,'Asia/Almaty'],
  ['Karachi',24.8607,67.0011,'Asia/Karachi'],
  ['Delhi',28.6139,77.2090,'Asia/Kolkata'],
  ['Mumbai',19.0760,72.8777,'Asia/Kolkata'],
  ['Bengaluru',12.9716,77.5946,'Asia/Kolkata'],
  ['Kathmandu',27.7172,85.3240,'Asia/Kathmandu'],
  ['Dhaka',23.8103,90.4125,'Asia/Dhaka'],
  ['Colombo',6.9271,79.8612,'Asia/Colombo'],
  ['Malé',4.1755,73.5093,'Indian/Maldives'],
  // Southeast and east Asia
  ['Bangkok',13.7563,100.5018,'Asia/Bangkok'],
  ['Kuala Lumpur',3.1390,101.6869,'Asia/Kuala_Lumpur'],
  ['Singapore',1.3521,103.8198,'Asia/Singapore'],
  ['Jakarta',-6.2088,106.8456,'Asia/Jakarta'],
  ['Manila',14.5995,120.9842,'Asia/Manila'],
  ['Hanoi',21.0278,105.8342,'Asia/Ho_Chi_Minh'],
  ['Hong Kong',22.3193,114.1694,'Asia/Hong_Kong'],
  ['Taipei',25.0330,121.5654,'Asia/Taipei'],
  ['Shanghai',31.2304,121.4737,'Asia/Shanghai'],
  ['Beijing',39.9042,116.4074,'Asia/Shanghai'],
  ['Ulaanbaatar',47.9189,106.9176,'Asia/Ulaanbaatar'],
  ['Seoul',37.5665,126.9780,'Asia/Seoul'],
  ['Tokyo',35.6762,139.6503,'Asia/Tokyo'],
  // Oceania and the Pacific
  ['Perth',-31.9505,115.8605,'Australia/Perth'],
  ['Darwin',-12.4634,130.8456,'Australia/Darwin'],
  ['Melbourne',-37.8136,144.9631,'Australia/Melbourne'],
  ['Sydney',-33.8688,151.2093,'Australia/Sydney'],
  ['Auckland',-36.8485,174.7633,'Pacific/Auckland'],
  ['Wellington',-41.2865,174.7762,'Pacific/Auckland'],
  ['Suva',-18.1416,178.4419,'Pacific/Fiji'],
  ['Apia',-13.8333,-171.7500,'Pacific/Apia'],
  ['London, KI',1.9849,-157.4757,'Pacific/Kiritimati'],
  ['Papeete',-17.5516,-149.5585,'Pacific/Tahiti'],
  ['Honolulu',21.3099,-157.8581,'Pacific/Honolulu'],
  // North and Central America
  ['Anchorage',61.2181,-149.9003,'America/Anchorage'],
  ['Vancouver',49.2827,-123.1207,'America/Vancouver'],
  ['San Francisco',37.7749,-122.4194,'America/Los_Angeles'],
  ['Los Angeles',34.0522,-118.2437,'America/Los_Angeles'],
  ['Denver',39.7392,-104.9903,'America/Denver'],
  ['Chicago',41.8781,-87.6298,'America/Chicago'],
  ['Toronto',43.6532,-79.3832,'America/Toronto'],
  ['Montréal',45.5017,-73.5673,'America/Toronto'],
  ['Miami',25.7617,-80.1918,'America/New_York'],
  ['Mexico City',19.4326,-99.1332,'America/Mexico_City'],
  ['Havana',23.1136,-82.3666,'America/Havana'],
  ['Panama City',8.9824,-79.5199,'America/Panama'],
  // South America
  ['Bogotá',4.7110,-74.0721,'America/Bogota'],
  ['Lima',-12.0464,-77.0428,'America/Lima'],
  ['Santiago',-33.4489,-70.6693,'America/Santiago'],
  ['Buenos Aires',-34.6037,-58.3816,'America/Argentina/Buenos_Aires'],
  ['Manaus',-3.1190,-60.0217,'America/Manaus'],
  ['Brasília',-15.7939,-47.8828,'America/Sao_Paulo'],
  ['Rio',-22.9068,-43.1729,'America/Sao_Paulo'],
  ['Recife',-8.0476,-34.8770,'America/Recife']
].map(([name,lat,lon,zone])=>({name,lat,lon,zone}));

module.exports={sun,solarDay,distance,route,cities};
