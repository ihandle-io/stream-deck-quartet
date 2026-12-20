'use strict';
/*
 * ISS · NORAD 25544. SGP4 estimates, not live station telemetry.
 * CelesTrak GP / SatNOGS. Element sets expire at +72 h; predictions can
 * drift during reboosts, maneuvers and changing drag. Next pass includes
 * one already underway. Times are UTC milliseconds. Geometric elevation
 * assumes sea level, an unobstructed horizon and no atmospheric refraction.
 * Daylight and Earth shadow are NOT tested, so a pass needn't be visible.
 * The observer's coordinates never leave this process.
 * satellite.js 6.0.2 (MIT) is bundled at the end. See satellite-LICENSE.txt.
 */
const fs = require('node:fs');
const {join} = require('node:path');
const {homedir} = require('node:os');
const https = require('node:https');
const minute = 60000, hour = 60*minute, day = 24*hour, maxAge = 3*day;
const rad = Math.PI/180, deg = 1/rad;
const folder = process.platform==='win32'?
  join(process.env.LOCALAPPDATA||join(homedir(),'AppData','Local'),'AtlasDeck','Cache'):
  join(homedir(), 'Library','Caches','AtlasDeck');
const file = join(folder, 'iss-v1.json'), lock = file+'.lock';
const sources = {
  celestrak:'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON',
  satnogs:'https://db.satnogs.org/api/tle/?norad_cat_id=25544'
};
const finite = Number.isFinite;
const bounded = (n,low,high) => finite(n) && low<=n && n<=high;
const usable = (record,t) => !!record && bounded(t-record.epoch,-3*hour,maxAge);
function checksum(line,n) {
  if(typeof line!=='string' || line.length!==69 || !line.startsWith(n+' 25544') || !/^[ 0-9A-Z.+-]+$/.test(line)) return false;
  let sum=0;
  for(const ch of line.slice(0,68)) sum+=ch==='-' ? 1 : Number(ch)||0;
  return String(sum%10)===line[68];
}
function decode(src,row,now) {
  try {
    let rec;
    if(src==='celestrak'){
      if(row.NORAD_CAT_ID!==25544 || row.OBJECT_ID!=='1998-067A' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z?$/.test(row.EPOCH)) return null;
      const fields=['MEAN_MOTION','ECCENTRICITY','INCLINATION','RA_OF_ASC_NODE','ARG_OF_PERICENTER','MEAN_ANOMALY','MEAN_MOTION_DOT','MEAN_MOTION_DDOT','BSTAR'];
      if(fields.some(k=>!finite(row[k])))return null;
      rec=sat.json2satrec(row);
    }else if(src==='satnogs'){
      if(row.norad_cat_id!==25544 || !checksum(row.tle1,1) || !checksum(row.tle2,2) ||
        !row.tle1.startsWith('1 25544U 98067A ')) return null;
      rec=sat.twoline2satrec(row.tle1,row.tle2);
    }else return null;
    const epoch=Math.round((rec.jdsatepoch-2440587.5)*day);
    if(rec.satnum!=='25544' || rec.error!==0 || !usable({epoch},now) ||
      !bounded(rec.inclo*deg,51,52) || !bounded(rec.ecco,0,.02) ||
      !bounded(rec.no*1440/(2*Math.PI),15,16) || !bounded(rec.bstar,-.1,.1) ||
      [rec.nodeo,rec.argpo,rec.mo].some(n=>!bounded(n,0,2*Math.PI)) ||
      !finite(rec.ndot) || !finite(rec.nddot)) return null;
    const entry={rec,epoch,src,row};
    return sample(entry,epoch)&&sample(entry,now)?entry:null;
  }catch{return null}
}
function sample(entry,t) {
  if(!usable(entry,t))return null;
  try {
    const date=new Date(t),state=sat.propagate(entry.rec,date);
    if(!state || entry.rec.error!==0)return null;
    const p=sat.eciToGeodetic(state.position,sat.gstime(date));
    const lat=p.latitude*deg,lon=p.longitude*deg,alt=p.height;
    const {x,y,z}=state.velocity,speed=Math.hypot(x,y,z);
    if(!bounded(alt,200,600)||!bounded(speed,7.3,8.1)||!bounded(lat,-53,53)||!bounded(lon,-180,180))return null;
    return {lat,lon,alt,speed,epoch:entry.epoch};
  }catch{return null}
}
let current=null,last=0,loaded=false,inFlight=null;
function local(now=Date.now()) {
  loaded=true;
  try{
    const info=fs.lstatSync(file);
    if(!info.isFile() || info.size>65536)return;
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(bounded(data.attempt,0,now+minute))last=Math.max(data.attempt,last);
    const cached=decode(data.src,data.row,now);
    if(cached && (!current||current.epoch<cached.epoch))current=cached;
  }catch{/* cold start, malformed or inaccessible cache */}
}
function load(t){
  if(!loaded)local();
  return usable(current,t)?current:null;
}
function position(t=Date.now()){
  return finite(t)?sample(load(t),t):null;
}
function track(t=Date.now()){
  const entry=finite(t)&&load(t);
  if(!entry)return [];
  const points=[];
  for(let i=0;i<=93;i++){
    const p=sample(entry,t+i*minute);
    if(!p)break;
    points.push({lat:p.lat,lon:p.lon});
  }
  return points;
}
function nextPass(lat,lon,t=Date.now()){
  if(!bounded(lat,-90,90)||!bounded(lon,-180,180)||!finite(t))return null;
  const entry=load(t);
  if(!entry)return null;
  const observer={latitude:lat*rad,longitude:lon*rad,height:0};
  const elev=ms=>{
    const date=new Date(ms),s=sat.propagate(entry.rec,date);
    if(!s||entry.rec.error!==0)throw Error('SGP4');
    const ecf=sat.eciToEcf(s.position,sat.gstime(date));
    const angle=sat.ecfToLookAngles(observer,ecf).elevation*deg;
    if(!finite(angle))throw Error('No angle');
    return angle;
  };
  // Bracket each horizon crossing on a 45 s grid, then refine within 100 ms.
  const cross=(a,b,up)=>{
    while(b-a>100){
      const mid=Math.floor((a+b)/2);
      if((elev(mid)>=0)===up)b=mid;else a=mid;
    }
    return Math.round((a+b)/2);
  };
  const max=(a,b)=>{
    while(b-a>180){
      const d=Math.floor((b-a)/3);
      if(elev(a+d)<elev(b-d))a+=d;else b-=d;
    }
    return Math.round((a+b)/2);
  };
  try{
    const step=45000, limit=Math.min(t+day,entry.epoch+maxAge);
    let at=Math.floor(t),start=null;
    if(elev(at)>=0){
      const lower=at-18*minute;
      while(at>lower && elev(at)>=0)at-=step;
      if(at<=lower)return null;
    }
    for(;at<limit+(start===null?0:18*minute);at+=step){
      const endStep=Math.min(at+step,entry.epoch+maxAge);
      if(endStep<=at)break;
      const high=elev(endStep)>=0;
      if(start===null && high){
        start=cross(at,endStep,true);
        if(start>limit)break;
      }else if(start!==null && !high){
        const end=cross(at,endStep,false),peak=max(start,end),elevation=elev(peak);
        if(end>=t && elevation>=10)return {start,peak,end,elevation};
        start=null;
      }
    }
  }catch{/* no reliable prediction */}
  return null;
}
function request(src){
  return new Promise(resolve=>{
    const req=https.get(sources[src],{agent:false,signal:AbortSignal.timeout(6000),
      headers:{Accept:'application/json','User-Agent':'AtlasDeck/1.0 ISS orbit display'}},res=>{
      const chunks=[];
      let bytes=0;
      res.on('error',()=>resolve(null));
      res.on('aborted',()=>resolve(null));
      if(res.statusCode!==200){res.destroy();resolve(null);return}
      res.on('data',buf=>{
        bytes+=buf.length;
        if(bytes>32768){res.destroy();resolve(null)}
        else chunks.push(buf);
      });
      res.on('end',()=>{
        try{
          const rows=JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if(!Array.isArray(rows)||rows.length!==1)return resolve(null);
          resolve(decode(src,rows[0],Date.now()));
        }catch{resolve(null)}
      });
    });
    req.on('error',()=>resolve(null));
  });
}
function store(){
  const temp=file+'.'+process.pid+'.'+Date.now()+'.tmp';
  const data={attempt:last,src:current?.src,row:current?.row};
  try{
    fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});
    fs.renameSync(temp,file);
  }catch(e){
    try{fs.unlinkSync(temp)}catch{}
    throw e;
  }
}
async function update(){
  const now=Date.now(),recent=()=>bounded(now-last,-minute,2*hour-1);
  let owner=false;
  try{
    local(now);
    if(recent())return;
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    try{
      if(now-fs.lstatSync(lock).mtimeMs>3*minute)fs.unlinkSync(lock);
    }catch{}
    fs.writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600});
    owner=true;
    local(now);
    if(recent())return;
    // Reserve the entire interval before I/O, even on HTTP errors or restarts.
    last=now;
    store();
    for(const src of ['celestrak','satnogs']){
      const candidate=await request(src);
      if(candidate&&(!current||candidate.epoch>current.epoch)){
        current=candidate;
        store();
      }
      if(candidate && now-candidate.epoch<=day)break;
    }
  }finally{
    if(owner)try{fs.unlinkSync(lock)}catch{}
  }
}
function refresh(){
  if(!inFlight)inFlight=update().catch(()=>{}).then(()=>!!load(Date.now())).finally(()=>{inFlight=null});
  return inFlight;
}
module.exports={position,track,nextPass,refresh};

// satellite.js 6.0.2 (MIT)
var sat=(()=>{var D0=Object.defineProperty;var ar=Object.getOwnPropertyDescriptor;var rr=Object.getOwnPropertyNames;var vr=Object.prototype.hasOwnProperty;var or=(a,v)=>{for(var o in v)D0(a,o,{get:v[o],enumerable:!0})},nr=(a,v,o,d)=>{if(v&&typeof v=="object"||typeof v=="function")for(let e of rr(v))!vr.call(a,e)&&e!==o&&D0(a,e,{get:()=>v[e],enumerable:!(d=ar(v,e))||d.enumerable});return a};var er=a=>nr(D0({},"__esModule",{value:!0}),a);var Mr={};or(Mr,{ecfToLookAngles:()=>X0,eciToEcf:()=>S0,eciToGeodetic:()=>H0,gstime:()=>L0,json2satrec:()=>B0,propagate:()=>Y0,twoline2satrec:()=>k0});var _a=Math.PI,j=_a*2,Ja=_a/180,ur=180/_a,dr=1440,hr=398600.8,Za=6378.135,Ka=60/Math.sqrt(Za*Za*Za/hr),E0=Za*Ka/60,tr=1/Ka,r0=.001082616,ir=-253881e-11,mr=-165597e-11,v0=ir/r0,x0=2/3,I0=1440/(2*_a);function P0(a,v){for(var o=[31,a%4===0?29:28,31,30,31,30,31,31,30,31,30,31],d=Math.floor(v),e=1,h=0;d>h+o[e-1]&&e<12;)h+=o[e-1],e+=1;var l=e,z=d-h,i=(v-d)*24,u=Math.floor(i);i=(i-u)*60;var x=Math.floor(i),M=(i-x)*60;return{mon:l,day:z,hr:u,minute:x,sec:M}}function F0(a,v,o,d,e,h){var l=arguments.length>6&&arguments[6]!==void 0?arguments[6]:0;return 367*a-Math.floor(7*(a+Math.floor((v+9)/12))*.25)+Math.floor(275*v/9)+o+17210135e-1+((l/6e4+h/60+e)/60+d)/24}function c0(a,v,o,d,e,h){var l=arguments.length>6&&arguments[6]!==void 0?arguments[6]:0;if(a instanceof Date){var z=a;return F0(z.getUTCFullYear(),z.getUTCMonth()+1,z.getUTCDate(),z.getUTCHours(),z.getUTCMinutes(),z.getUTCSeconds(),z.getUTCMilliseconds())}return F0(a,v,o,d,e,h,l)}function Z0(a,v){var o=a.e3,d=a.ee2,e=a.peo,h=a.pgho,l=a.pho,z=a.pinco,i=a.plo,u=a.se2,x=a.se3,M=a.sgh2,U=a.sgh3,N=a.sgh4,H=a.sh2,Q=a.sh3,A=a.si2,f=a.si3,X=a.sl2,E=a.sl3,L=a.sl4,O=a.t,t=a.xgh2,p=a.xgh3,s=a.xgh4,F=a.xh2,R=a.xh3,Y=a.xi2,w=a.xi3,da=a.xl2,W=a.xl3,aa=a.xl4,y=a.zmol,ha=a.zmos,J=v.init,S=v.opsmode,ia=v.ep,ra=v.inclp,g=v.nodep,pa=v.argpp,ma=v.mp,c,m,va,k,K,T,Oa,oa,sa,C,I,na,P,q,Z,D,b,G,$,B,V,ca=119459e-10,xa=.01675,ga=.00015835218,za=.0549;V=ha+ca*O,J==="y"&&(V=ha),B=V+2*xa*Math.sin(V),b=Math.sin(B),C=.5*b*b-.25,I=-.5*b*Math.cos(B);var Aa=u*C+x*I,Ta=A*C+f*I,ua=X*C+E*I+L*b,r=M*C+U*I+N*b,fa=H*C+Q*I;V=y+ga*O,J==="y"&&(V=y),B=V+2*za*Math.sin(V),b=Math.sin(B),C=.5*b*b-.25,I=-.5*b*Math.cos(B);var Na=d*C+o*I,Ca=Y*C+w*I,Ba=da*C+W*I+aa*b,ea=t*C+p*I+s*b,la=F*C+R*I;return na=Aa+Na,Z=Ta+Ca,D=ua+Ba,P=r+ea,q=fa+la,J==="n"&&(na-=e,Z-=z,D-=i,P-=h,q-=l,ra+=Z,ia+=na,k=Math.sin(ra),va=Math.cos(ra),ra>=.2?(q/=k,P-=va*q,pa+=P,g+=q,ma+=D):(T=Math.sin(g),K=Math.cos(g),c=k*T,m=k*K,Oa=q*K+Z*va*T,oa=-q*T+Z*va*K,c+=Oa,m+=oa,g%=j,g<0&&S==="a"&&(g+=j),G=ma+pa+va*g,sa=D+P-Z*g*k,G+=sa,$=g,g=Math.atan2(c,m),g<0&&S==="a"&&(g+=j),Math.abs($-g)>_a&&(g<$?g+=j:g-=j),ma+=D,pa=G-ma-va*g)),{ep:ia,inclp:ra,nodep:g,argpp:pa,mp:ma}}function sr(a){var v=a.epoch,o=a.ep,d=a.argpp,e=a.tc,h=a.inclp,l=a.nodep,z=a.np,i,u,x,M,U,N,H,Q,A,f,X,E,L,O,t,p,s,F,R,Y,w,da,W,aa,y,ha,J,S,ia,ra,g,pa,ma,c,m,va,k,K,T,Oa,oa,sa,C,I,na,P,q,Z,D,b,G,$,B,V,ca,xa,ga,za,Aa,Ta,ua,r,fa,Na=.01675,Ca=.0549,Ba=29864797e-13,ea=47968065e-14,la=.39785416,Ga=.91744867,qa=.1945905,ba=-.98088458,Xa=z,Fa=o,Ya=Math.sin(l),Ua=Math.cos(l),La=Math.sin(d),wa=Math.cos(d),Ia=Math.sin(h),Pa=Math.cos(h),ya=Fa*Fa,n=1-ya,Va=Math.sqrt(n),Ha=0,$a=0,_=0,d0=0,h0=0,Wa=v+18261.5+e/1440,Sa=(4.523602-.00092422029*Wa)%j,Ma=Math.sin(Sa),ka=Math.cos(Sa),o0=.91375164-.03568096*ka,n0=Math.sqrt(1-o0*o0),Da=.089683511*Ma/n0,Ea=Math.sqrt(1-Da*Da),ta=5.8351514+.001944368*Wa,ja=.39785416*Ma/n0,l0=Ea*ka+.91744867*Da*Ma;ja=Math.atan2(ja,l0),ja+=ta-Sa;var z0=Math.cos(ja),f0=Math.sin(ja);Y=qa,w=ba,aa=Ga,y=la,da=Ua,W=Ya,X=Ba;for(var M0=1/Xa,t0=0;t0<2;)t0+=1,i=Y*da+w*aa*W,x=-w*da+Y*aa*W,H=-Y*W+w*aa*da,Q=w*y,A=w*W+Y*aa*da,f=Y*y,u=Pa*H+Ia*Q,M=Pa*A+Ia*f,U=-Ia*H+Pa*Q,N=-Ia*A+Pa*f,E=i*wa+u*La,L=x*wa+M*La,O=-i*La+u*wa,t=-x*La+M*wa,p=U*La,s=N*La,F=U*wa,R=N*wa,ua=12*E*E-3*O*O,r=24*E*L-6*O*t,fa=12*L*L-3*t*t,$=3*(i*i+u*u)+ua*ya,B=6*(i*x+u*M)+r*ya,V=3*(x*x+M*M)+fa*ya,ca=-6*i*U+ya*(-24*E*F-6*O*p),xa=-6*(i*N+x*U)+ya*(-24*(L*F+E*R)+-6*(O*s+t*p)),ga=-6*x*N+ya*(-24*L*R-6*t*s),za=6*u*U+ya*(24*E*p-6*O*F),Aa=6*(M*U+u*N)+ya*(24*(L*p+E*s)-6*(t*F+O*R)),Ta=6*M*N+ya*(24*L*s-6*t*R),$=$+$+n*ua,B=B+B+n*r,V=V+V+n*fa,q=X*M0,P=-.5*q/Va,Z=q*Va,na=-15*Fa*Z,D=E*O+L*t,b=L*O+E*t,G=L*t-E*O,t0===1&&(ha=na,J=P,S=q,ia=Z,ra=D,g=b,pa=G,ma=$,c=B,m=V,va=ca,k=xa,K=ga,T=za,Oa=Aa,oa=Ta,sa=ua,C=r,I=fa,Y=z0,w=f0,aa=o0,y=n0,da=Ea*Ua+Da*Ya,W=Ya*Ea-Ua*Da,X=ea);var i0=(4.7199672+(.2299715*Wa-ta))%j,p0=(6.2565837+.017201977*Wa)%j,u0=2*ha*g,Ra=2*ha*pa,a0=2*J*k,y0=2*J*(K-va),q0=-2*S*c,b0=-2*S*(m-ma),w0=-2*S*(-21-9*ya)*Na,e0=2*ia*C,O0=2*ia*(I-sa),T0=-18*ia*Na,m0=-2*J*Oa,g0=-2*J*(oa-T),s0=2*na*b,N0=2*na*G,C0=2*P*xa,G0=2*P*(ga-ca),V0=-2*q*B,W0=-2*q*(V-$),J0=-2*q*(-21-9*ya)*Ca,K0=2*Z*r,Q0=2*Z*(fa-ua),$0=-18*Z*Ca,j0=-2*P*Aa,R0=-2*P*(Ta-za);return{snodm:Ya,cnodm:Ua,sinim:Ia,cosim:Pa,sinomm:La,cosomm:wa,day:Wa,e3:N0,ee2:s0,em:Fa,emsq:ya,gam:ta,peo:Ha,pgho:d0,pho:h0,pinco:$a,plo:_,rtemsq:Va,se2:u0,se3:Ra,sgh2:e0,sgh3:O0,sgh4:T0,sh2:m0,sh3:g0,si2:a0,si3:y0,sl2:q0,sl3:b0,sl4:w0,s1:na,s2:P,s3:q,s4:Z,s5:D,s6:b,s7:G,ss1:ha,ss2:J,ss3:S,ss4:ia,ss5:ra,ss6:g,ss7:pa,sz1:ma,sz2:c,sz3:m,sz11:va,sz12:k,sz13:K,sz21:T,sz22:Oa,sz23:oa,sz31:sa,sz32:C,sz33:I,xgh2:K0,xgh3:Q0,xgh4:$0,xh2:j0,xh3:R0,xi2:C0,xi3:G0,xl2:V0,xl3:W0,xl4:J0,nm:Xa,z1:$,z2:B,z3:V,z11:ca,z12:xa,z13:ga,z21:za,z22:Aa,z23:Ta,z31:ua,z32:r,z33:fa,zmol:i0,zmos:p0}}function xr(a){var v=a.cosim,o=a.argpo,d=a.s1,e=a.s2,h=a.s3,l=a.s4,z=a.s5,i=a.sinim,u=a.ss1,x=a.ss2,M=a.ss3,U=a.ss4,N=a.ss5,H=a.sz1,Q=a.sz3,A=a.sz11,f=a.sz13,X=a.sz21,E=a.sz23,L=a.sz31,O=a.sz33,t=a.t,p=a.tc,s=a.gsto,F=a.mo,R=a.mdot,Y=a.no,w=a.nodeo,da=a.nodedot,W=a.xpidot,aa=a.z1,y=a.z3,ha=a.z11,J=a.z13,S=a.z21,ia=a.z23,ra=a.z31,g=a.z33,pa=a.ecco,ma=a.eccsq,c=a.emsq,m=a.em,va=a.argpm,k=a.inclm,K=a.mm,T=a.nm,Oa=a.nodem,oa=a.irez,sa=a.atime,C=a.d2201,I=a.d2211,na=a.d3210,P=a.d3222,q=a.d4410,Z=a.d4422,D=a.d5220,b=a.d5232,G=a.d5421,$=a.d5433,B=a.dedt,V=a.didt,ca=a.dmdt,xa=a.dnodt,ga=a.domdt,za=a.del1,Aa=a.del2,Ta=a.del3,ua=a.xfact,r=a.xlamo,fa=a.xli,Na=a.xni,Ca,Ba,ea,la,Ga,qa,ba,Xa,Fa,Ya,Ua,La,wa,Ia,Pa,ya,n,Va,Ha,$a,_,d0,h0,Wa,Sa,Ma,ka,o0,n0,Da,Ea,ta,ja=17891679e-13,l0=21460748e-13,z0=22123015e-14,f0=17891679e-13,M0=73636953e-16,t0=21765803e-16,i0=.0043752690880113,p0=37393792e-14,u0=11428639e-14,Ra=.00015835218,a0=119459e-10;oa=0,T<.0052359877&&T>.0034906585&&(oa=1),T>=.00826&&T<=.00924&&m>=.5&&(oa=2);var y0=u*a0*N,q0=x*a0*(A+f),b0=-a0*M*(H+Q-14-6*c),w0=U*a0*(L+O-6),e0=-a0*x*(X+E);(k<.052359877||k>_a-.052359877)&&(e0=0),i!==0&&(e0/=i);var O0=w0-v*e0;B=y0+d*Ra*z,V=q0+e*Ra*(ha+J),ca=b0-Ra*h*(aa+y-14-6*c);var T0=l*Ra*(ra+g-6),m0=-Ra*e*(S+ia);(k<.052359877||k>_a-.052359877)&&(m0=0),ga=O0+T0,xa=e0,i!==0&&(ga-=v/i*m0,xa+=m0/i);var g0=0,s0=(s+p*i0)%j;if(m+=B*t,k+=V*t,va+=ga*t,Oa+=xa*t,K+=ca*t,oa!==0){if(Da=Math.pow(T/Ka,x0),oa===2){Ea=v*v;var N0=m;m=pa;var C0=c;c=ma,ta=m*c,Ia=-.306-(m-.64)*.44,m<=.65?(Pa=3.616-13.247*m+16.29*c,n=-19.302+117.39*m-228.419*c+156.591*ta,Va=-18.9068+109.7927*m-214.6334*c+146.5816*ta,Ha=-41.122+242.694*m-471.094*c+313.953*ta,$a=-146.407+841.88*m-1629.014*c+1083.435*ta,_=-532.114+3017.977*m-5740.032*c+3708.276*ta):(Pa=-72.099+331.819*m-508.738*c+266.724*ta,n=-346.844+1582.851*m-2415.925*c+1246.113*ta,Va=-342.585+1554.908*m-2366.899*c+1215.972*ta,Ha=-1052.797+4758.686*m-7193.992*c+3651.957*ta,$a=-3581.69+16178.11*m-24462.77*c+12422.52*ta,m>.715?_=-5149.66+29936.92*m-54087.36*c+31324.56*ta:_=1464.74-4664.75*m+3763.64*c),m<.7?(Wa=-919.2277+4988.61*m-9064.77*c+5542.21*ta,d0=-822.71072+4568.6173*m-8491.4146*c+5337.524*ta,h0=-853.666+4690.25*m-8624.77*c+5341.4*ta):(Wa=-37995.78+161616.52*m-229838.2*c+109377.94*ta,d0=-51752.104+218913.95*m-309468.16*c+146349.42*ta,h0=-40023.88+170470.89*m-242699.48*c+115605.82*ta),Sa=i*i,Ca=.75*(1+2*v+Ea),Ba=1.5*Sa,la=1.875*i*(1-2*v-3*Ea),Ga=-1.875*i*(1+2*v-3*Ea),ba=35*Sa*Ca,Xa=39.375*Sa*Sa,Fa=9.84375*i*(Sa*(1-2*v-5*Ea)+.33333333*(-2+4*v+6*Ea)),Ya=i*(4.92187512*Sa*(-2-4*v+10*Ea)+6.56250012*(1+2*v-3*Ea)),Ua=29.53125*i*(2-8*v+Ea*(-12+8*v+10*Ea)),La=29.53125*i*(-2-8*v+Ea*(12+8*v-10*Ea)),o0=T*T,n0=Da*Da,ka=3*o0*n0,Ma=ka*f0,C=Ma*Ca*Ia,I=Ma*Ba*Pa,ka*=Da,Ma=ka*p0,na=Ma*la*n,P=Ma*Ga*Va,ka*=Da,Ma=2*ka*M0,q=Ma*ba*Ha,Z=Ma*Xa*$a,ka*=Da,Ma=ka*u0,D=Ma*Fa*_,b=Ma*Ya*h0,Ma=2*ka*t0,G=Ma*Ua*d0,$=Ma*La*Wa,r=(F+w+w-(s0+s0))%j,ua=R+ca+2*(da+xa-i0)-Y,m=N0,c=C0}oa===1&&(wa=1+c*(-2.5+.8125*c),n=1+2*c,ya=1+c*(-6+6.60937*c),Ca=.75*(1+v)*(1+v),ea=.9375*i*i*(1+3*v)-.75*(1+v),qa=1+v,qa*=1.875*qa*qa,za=3*T*T*Da*Da,Aa=2*za*Ca*wa*ja,Ta=3*za*qa*ya*z0*Da,za=za*ea*n*l0*Da,r=(F+w+o-s0)%j,ua=R+W+ca+ga+xa-(Y+i0)),fa=r,Na=Y,sa=0,T=Y+g0}return{em:m,argpm:va,inclm:k,mm:K,nm:T,nodem:Oa,irez:oa,atime:sa,d2201:C,d2211:I,d3210:na,d3222:P,d4410:q,d4422:Z,d5220:D,d5232:b,d5421:G,d5433:$,dedt:B,didt:V,dmdt:ca,dndt:g0,dnodt:xa,domdt:ga,del1:za,del2:Aa,del3:Ta,xfact:ua,xlamo:r,xli:fa,xni:Na}}function A0(a){var v=(a-2451545)/36525,o=-62e-7*v*v*v+.093104*v*v+(876600*3600+8640184812866e-6)*v+67310.54841;return o=o*Ja/240%j,o<0&&(o+=j),o}function L0(a,v,o,d,e,h,l){return a instanceof Date?A0(c0(a)):A0(v!==void 0?c0(a,v,o,d,e,h,l):a)}function cr(a){var v=a.ecco,o=a.epoch,d=a.inclo,e=a.opsmode,h=a.no,l=v*v,z=1-l,i=Math.sqrt(z),u=Math.cos(d),x=u*u,M=Math.pow(Ka/h,x0),U=.75*r0*(3*x-1)/(i*z),N=U/(M*M),H=M*(1-N*N-N*(1/3+134*N*N/81));N=U/(H*H),h/=1+N;var Q=Math.pow(Ka/h,x0),A=Math.sin(d),f=Q*z,X=1-5*x,E=-X-x-x,L=1/Q,O=f*f,t=Q*(1-v),p="n",s;if(e==="a"){var F=o-7305,R=Math.floor(F+1e-8),Y=F-R,w=.017202791694070362,da=1.7321343856509375,W=5075514194322695e-30,aa=w+j;s=(da+w*R+aa*Y+F*F*W)%j,s<0&&(s+=j)}else s=L0(o+24332815e-1);return{no:h,method:p,ainv:L,ao:Q,con41:E,con42:X,cosio:u,cosio2:x,eccsq:l,omeosq:z,posq:O,rp:t,rteosq:i,sinio:A,gsto:s}}function gr(a){var v=a.irez,o=a.d2201,d=a.d2211,e=a.d3210,h=a.d3222,l=a.d4410,z=a.d4422,i=a.d5220,u=a.d5232,x=a.d5421,M=a.d5433,U=a.dedt,N=a.del1,H=a.del2,Q=a.del3,A=a.didt,f=a.dmdt,X=a.dnodt,E=a.domdt,L=a.argpo,O=a.argpdot,t=a.t,p=a.tc,s=a.gsto,F=a.xfact,R=a.xlamo,Y=a.no,w=a.atime,da=a.em,W=a.argpm,aa=a.inclm,y=a.xli,ha=a.mm,J=a.xni,S=a.nodem,ia=a.nm,ra=.13130908,g=2.8843198,pa=.37448087,ma=5.7686396,c=.95240898,m=1.8014998,va=1.050833,k=4.4108898,K=.0043752690880113,T=720,Oa=-720,oa=259200,sa,C,I,na,P,q,Z,D,b=0,G=0,$=(s+p*K)%j;if(da+=U*t,aa+=A*t,W+=E*t,S+=X*t,ha+=f*t,v!==0){(w===0||t*w<=0||Math.abs(t)<Math.abs(w))&&(w=0,J=Y,y=R),t>0?sa=T:sa=Oa;for(var B=381;B===381;)v!==2?(Z=N*Math.sin(y-ra)+H*Math.sin(2*(y-g))+Q*Math.sin(3*(y-pa)),P=J+F,q=N*Math.cos(y-ra)+2*H*Math.cos(2*(y-g))+3*Q*Math.cos(3*(y-pa)),q*=P):(D=L+O*w,I=D+D,C=y+y,Z=o*Math.sin(I+y-ma)+d*Math.sin(y-ma)+e*Math.sin(D+y-c)+h*Math.sin(-D+y-c)+l*Math.sin(I+C-m)+z*Math.sin(C-m)+i*Math.sin(D+y-va)+u*Math.sin(-D+y-va)+x*Math.sin(D+C-k)+M*Math.sin(-D+C-k),P=J+F,q=o*Math.cos(I+y-ma)+d*Math.cos(y-ma)+e*Math.cos(D+y-c)+h*Math.cos(-D+y-c)+i*Math.cos(D+y-va)+u*Math.cos(-D+y-va)+2*(l*Math.cos(I+C-m)+z*Math.cos(C-m)+x*Math.cos(D+C-k)+M*Math.cos(-D+C-k)),q*=P),Math.abs(t-w)>=T?B=381:(G=t-w,B=0),B===381&&(y+=P*sa+Z*oa,J+=Z*sa+q*oa,w+=sa);ia=J+Z*G+q*G*G*.5,na=y+P*G+Z*G*G*.5,v!==1?(ha=na-2*S+2*$,b=ia-Y):(ha=na-S-W+$,b=ia-Y),ia=Y+b}return{atime:w,em:da,argpm:W,inclm:aa,xli:y,mm:ha,xni:J,nodem:S,dndt:b,nm:ia}}var Qa;(function(a){a[a.None=0]="None",a[a.MeanEccentricityOutOfRange=1]="MeanEccentricityOutOfRange",a[a.MeanMotionBelowZero=2]="MeanMotionBelowZero",a[a.PerturbedEccentricityOutOfRange=3]="PerturbedEccentricityOutOfRange",a[a.SemiLatusRectumBelowZero=4]="SemiLatusRectumBelowZero",a[a.Decayed=6]="Decayed"})(Qa||(Qa={}));function _0(a,v){var o,d,e,h,l,z,i,u,x,M,U,N,H,Q,A,f,X,E,L,O,t,p,s,F,R,Y,w,da=15e-13;a.t=v,a.error=Qa.None;var W=a.mo+a.mdot*a.t,aa=a.argpo+a.argpdot*a.t,y=a.nodeo+a.nodedot*a.t;x=aa,t=W;var ha=a.t*a.t;if(s=y+a.nodecf*ha,X=1-a.cc1*a.t,E=a.bstar*a.cc4*a.t,L=a.t2cof*ha,a.isimp!==1){i=a.omgcof*a.t;var J=1+a.eta*Math.cos(W);z=a.xmcof*(J*J*J-a.delmo),f=i+z,t=W+f,x=aa-f,N=ha*a.t,H=N*a.t,X=X-a.d2*ha-a.d3*N-a.d4*H,E+=a.bstar*a.cc5*(Math.sin(t)-a.sinmao),L=L+a.t3cof*N+H*(a.t4cof+a.t*a.t5cof)}p=a.no;var S=a.ecco;if(O=a.inclo,a.method==="d"){Q=a.t;var ia={irez:a.irez,d2201:a.d2201,d2211:a.d2211,d3210:a.d3210,d3222:a.d3222,d4410:a.d4410,d4422:a.d4422,d5220:a.d5220,d5232:a.d5232,d5421:a.d5421,d5433:a.d5433,dedt:a.dedt,del1:a.del1,del2:a.del2,del3:a.del3,didt:a.didt,dmdt:a.dmdt,dnodt:a.dnodt,domdt:a.domdt,argpo:a.argpo,argpdot:a.argpdot,t:a.t,tc:Q,gsto:a.gsto,xfact:a.xfact,xlamo:a.xlamo,no:a.no,atime:a.atime,em:S,argpm:x,inclm:O,xli:a.xli,mm:t,xni:a.xni,nodem:s,nm:p},ra=gr(ia);S=ra.em,x=ra.argpm,O=ra.inclm,t=ra.mm,s=ra.nodem,p=ra.nm}if(p<=0)return a.error=Qa.MeanMotionBelowZero,null;var g=Math.pow(Ka/p,x0)*X*X;if(p=Ka/Math.pow(g,1.5),S-=E,S>=1||S<-.001)return a.error=Qa.MeanEccentricityOutOfRange,null;S<1e-6&&(S=1e-6),t+=a.no*L,R=t+x+s,s%=j,x%=j,R%=j,t=(R-x-s)%j;var pa={am:g,em:S,im:O,Om:s,om:x,mm:t,nm:p},ma=Math.sin(O),c=Math.cos(O),m=S;if(F=O,M=x,w=s,Y=t,h=ma,e=c,a.method==="d"){var va={inclo:a.inclo,init:"n",ep:m,inclp:F,nodep:w,argpp:M,mp:Y,opsmode:a.operationmode},k=Z0(a,va);if(m=k.ep,w=k.nodep,M=k.argpp,Y=k.mp,F=k.inclp,F<0&&(F=-F,w+=_a,M-=_a),m<0||m>1)return a.error=Qa.PerturbedEccentricityOutOfRange,null}a.method==="d"&&(h=Math.sin(F),e=Math.cos(F),a.aycof=-.5*v0*h,Math.abs(e+1)>15e-13?a.xlcof=-.25*v0*h*(3+5*e)/(1+e):a.xlcof=-.25*v0*h*(3+5*e)/da);var K=m*Math.cos(M);f=1/(g*(1-m*m));var T=m*Math.sin(M)+f*a.aycof,Oa=Y+M+w+f*a.xlcof*K,oa=(Oa-w)%j;u=oa,A=9999.9;for(var sa=1;Math.abs(A)>=1e-12&&sa<=10;)d=Math.sin(u),o=Math.cos(u),A=1-o*K-d*T,A=(oa-T*o+K*d-u)/A,Math.abs(A)>=.95&&(A>0?A=.95:A=-.95),u+=A,sa+=1;var C=K*o+T*d,I=K*d-T*o,na=K*K+T*T,P=g*(1-na);if(P<0)return a.error=Qa.SemiLatusRectumBelowZero,null;var q=g*(1-C),Z=Math.sqrt(g)*I/q,D=Math.sqrt(P)/q,b=Math.sqrt(1-na);f=I/(1+b);var G=g/q*(d-T-K*f),$=g/q*(o-K+T*f);U=Math.atan2(G,$);var B=($+$)*G,V=1-2*G*G;f=1/P;var ca=.5*r0*f,xa=ca*f;a.method==="d"&&(l=e*e,a.con41=3*l-1,a.x1mth2=1-l,a.x7thm1=7*l-1);var ga=q*(1-1.5*xa*b*a.con41)+.5*ca*a.x1mth2*V;if(ga<1)return a.error=Qa.Decayed,null;U-=.25*xa*a.x7thm1*B;var za=w+1.5*xa*e*B,Aa=F+1.5*xa*e*h*V,Ta=Z-p*ca*a.x1mth2*B/Ka,ua=D+p*ca*(a.x1mth2*V+1.5*a.con41)/Ka,r=Math.sin(U),fa=Math.cos(U),Na=Math.sin(za),Ca=Math.cos(za),Ba=Math.sin(Aa),ea=Math.cos(Aa),la=-Na*ea,Ga=Ca*ea,qa=la*r+Ca*fa,ba=Ga*r+Na*fa,Xa=Ba*r,Fa=la*fa-Ca*r,Ya=Ga*fa-Na*r,Ua=Ba*fa,La={x:ga*qa*Za,y:ga*ba*Za,z:ga*Xa*Za},wa={x:(Ta*qa+ua*Fa)*E0,y:(Ta*ba+ua*Ya)*E0,z:(Ta*Xa+ua*Ua)*E0};return{position:La,velocity:wa,meanElements:pa}}function U0(a,v){var o=v.opsmode,d=v.satn,e=v.epoch,h=v.xbstar,l=v.xecco,z=v.xargpo,i=v.xinclo,u=v.xmo,x=v.xno,M=v.xnodeo,U,N,H,Q,A,f,X,E,L,O,t,p,s,F,R,Y,w,da,W,aa,y,ha,J,S,ia,ra,g,pa,ma,c,m,va,k,K,T,Oa,oa,sa,C,I,na,P,q,Z,D,b,G,$,B,V,ca,xa,ga,za,Aa,Ta,ua=15e-13,r=a;r.isimp=0,r.method="n",r.aycof=0,r.con41=0,r.cc1=0,r.cc4=0,r.cc5=0,r.d2=0,r.d3=0,r.d4=0,r.delmo=0,r.eta=0,r.argpdot=0,r.omgcof=0,r.sinmao=0,r.t=0,r.t2cof=0,r.t3cof=0,r.t4cof=0,r.t5cof=0,r.x1mth2=0,r.x7thm1=0,r.mdot=0,r.nodedot=0,r.xlcof=0,r.xmcof=0,r.nodecf=0,r.irez=0,r.d2201=0,r.d2211=0,r.d3210=0,r.d3222=0,r.d4410=0,r.d4422=0,r.d5220=0,r.d5232=0,r.d5421=0,r.d5433=0,r.dedt=0,r.del1=0,r.del2=0,r.del3=0,r.didt=0,r.dmdt=0,r.dnodt=0,r.domdt=0,r.e3=0,r.ee2=0,r.peo=0,r.pgho=0,r.pho=0,r.pinco=0,r.plo=0,r.se2=0,r.se3=0,r.sgh2=0,r.sgh3=0,r.sgh4=0,r.sh2=0,r.sh3=0,r.si2=0,r.si3=0,r.sl2=0,r.sl3=0,r.sl4=0,r.gsto=0,r.xfact=0,r.xgh2=0,r.xgh3=0,r.xgh4=0,r.xh2=0,r.xh3=0,r.xi2=0,r.xi3=0,r.xl2=0,r.xl3=0,r.xl4=0,r.xlamo=0,r.zmol=0,r.zmos=0,r.atime=0,r.xli=0,r.xni=0,r.bstar=h,r.ecco=l,r.argpo=z,r.inclo=i,r.mo=u,r.no=x,r.nodeo=M,r.operationmode=o;var fa=78/Za+1,Na=42/Za,Ca=Na*Na*Na*Na;r.init="y",r.t=0;var Ba={satn:d,ecco:r.ecco,epoch:e,inclo:r.inclo,no:r.no,method:r.method,opsmode:r.operationmode},ea=cr(Ba),la=ea.ao,Ga=ea.con42,qa=ea.cosio,ba=ea.cosio2,Xa=ea.eccsq,Fa=ea.omeosq,Ya=ea.posq,Ua=ea.rp,La=ea.rteosq,wa=ea.sinio;if(r.no=ea.no,r.con41=ea.con41,r.gsto=ea.gsto,r.a=Math.pow(r.no*tr,-2/3),r.alta=r.a*(1+r.ecco)-1,r.altp=r.a*(1-r.ecco)-1,r.error=0,Fa>=0||r.no>=0){if(r.isimp=0,Ua<220/Za+1&&(r.isimp=1),g=fa,y=Ca,da=(Ua-1)*Za,da<156){g=da-78,da<98&&(g=20);var Ia=(120-g)/Za;y=Ia*Ia*Ia*Ia,g=g/Za+1}W=1/Ya,b=1/(la-g),r.eta=la*r.ecco*b,p=r.eta*r.eta,t=r.ecco*r.eta,aa=Math.abs(1-p),f=y*Math.pow(b,4),X=f/Math.pow(aa,3.5),Q=X*r.no*(la*(1+1.5*p+t*(4+p))+.375*r0*b/aa*r.con41*(8+3*p*(8+p))),r.cc1=r.bstar*Q,A=0,r.ecco>1e-4&&(A=-2*f*b*v0*r.no*wa/r.ecco),r.x1mth2=1-ba,r.cc4=2*r.no*X*la*Fa*(r.eta*(2+.5*p)+r.ecco*(.5+2*p)-r0*b/(la*aa)*(-3*r.con41*(1-2*t+p*(1.5-.5*t))+.75*r.x1mth2*(2*p-t*(1+p))*Math.cos(2*r.argpo))),r.cc5=2*X*la*Fa*(1+2.75*(p+t)+t*p),E=ba*ba,q=1.5*r0*W*r.no,Z=.5*q*r0*W,D=-.46875*mr*W*W*r.no,r.mdot=r.no+.5*q*La*r.con41+.0625*Z*La*(13-78*ba+137*E),r.argpdot=-.5*q*Ga+.0625*Z*(7-114*ba+395*E)+D*(3-36*ba+49*E),$=-q*qa,r.nodedot=$+(.5*Z*(4-19*ba)+2*D*(3-7*ba))*qa,G=r.argpdot+r.nodedot,r.omgcof=r.bstar*A*Math.cos(r.argpo),r.xmcof=0,r.ecco>1e-4&&(r.xmcof=-x0*f*r.bstar/t),r.nodecf=3.5*Fa*$*r.cc1,r.t2cof=1.5*r.cc1,Math.abs(qa+1)>15e-13?r.xlcof=-.25*v0*wa*(3+5*qa)/(1+qa):r.xlcof=-.25*v0*wa*(3+5*qa)/ua,r.aycof=-.5*v0*wa;var Pa=1+r.eta*Math.cos(r.mo);if(r.delmo=Pa*Pa*Pa,r.sinmao=Math.sin(r.mo),r.x7thm1=7*ba-1,2*_a/r.no>=225){r.method="d",r.isimp=1,na=0,R=r.inclo;var ya={epoch:e,ep:r.ecco,argpp:r.argpo,tc:na,inclp:r.inclo,nodep:r.nodeo,np:r.no,e3:r.e3,ee2:r.ee2,peo:r.peo,pgho:r.pgho,pho:r.pho,pinco:r.pinco,plo:r.plo,se2:r.se2,se3:r.se3,sgh2:r.sgh2,sgh3:r.sgh3,sgh4:r.sgh4,sh2:r.sh2,sh3:r.sh3,si2:r.si2,si3:r.si3,sl2:r.sl2,sl3:r.sl3,sl4:r.sl4,xgh2:r.xgh2,xgh3:r.xgh3,xgh4:r.xgh4,xh2:r.xh2,xh3:r.xh3,xi2:r.xi2,xi3:r.xi3,xl2:r.xl2,xl3:r.xl3,xl4:r.xl4,zmol:r.zmol,zmos:r.zmos},n=sr(ya);r.e3=n.e3,r.ee2=n.ee2,r.peo=n.peo,r.pgho=n.pgho,r.pho=n.pho,r.pinco=n.pinco,r.plo=n.plo,r.se2=n.se2,r.se3=n.se3,r.sgh2=n.sgh2,r.sgh3=n.sgh3,r.sgh4=n.sgh4,r.sh2=n.sh2,r.sh3=n.sh3,r.si2=n.si2,r.si3=n.si3,r.sl2=n.sl2,r.sl3=n.sl3,r.sl4=n.sl4,N=n.sinim,U=n.cosim,L=n.em,O=n.emsq,ha=n.s1,J=n.s2,S=n.s3,ia=n.s4,ra=n.s5,pa=n.ss1,ma=n.ss2,c=n.ss3,m=n.ss4,va=n.ss5,k=n.sz1,K=n.sz3,T=n.sz11,Oa=n.sz13,oa=n.sz21,sa=n.sz23,C=n.sz31,I=n.sz33,r.xgh2=n.xgh2,r.xgh3=n.xgh3,r.xgh4=n.xgh4,r.xh2=n.xh2,r.xh3=n.xh3,r.xi2=n.xi2,r.xi3=n.xi3,r.xl2=n.xl2,r.xl3=n.xl3,r.xl4=n.xl4,r.zmol=n.zmol,r.zmos=n.zmos,w=n.nm,B=n.z1,V=n.z3,ca=n.z11,xa=n.z13,ga=n.z21,za=n.z23,Aa=n.z31,Ta=n.z33;var Va={inclo:R,init:r.init,ep:r.ecco,inclp:r.inclo,nodep:r.nodeo,argpp:r.argpo,mp:r.mo,opsmode:r.operationmode},Ha=Z0(r,Va);r.ecco=Ha.ep,r.inclo=Ha.inclp,r.nodeo=Ha.nodep,r.argpo=Ha.argpp,r.mo=Ha.mp,s=0,F=0,Y=0;var $a={cosim:U,emsq:O,argpo:r.argpo,s1:ha,s2:J,s3:S,s4:ia,s5:ra,sinim:N,ss1:pa,ss2:ma,ss3:c,ss4:m,ss5:va,sz1:k,sz3:K,sz11:T,sz13:Oa,sz21:oa,sz23:sa,sz31:C,sz33:I,t:r.t,tc:na,gsto:r.gsto,mo:r.mo,mdot:r.mdot,no:r.no,nodeo:r.nodeo,nodedot:r.nodedot,xpidot:G,z1:B,z3:V,z11:ca,z13:xa,z21:ga,z23:za,z31:Aa,z33:Ta,ecco:r.ecco,eccsq:Xa,em:L,argpm:s,inclm:R,mm:Y,nm:w,nodem:F,irez:r.irez,atime:r.atime,d2201:r.d2201,d2211:r.d2211,d3210:r.d3210,d3222:r.d3222,d4410:r.d4410,d4422:r.d4422,d5220:r.d5220,d5232:r.d5232,d5421:r.d5421,d5433:r.d5433,dedt:r.dedt,didt:r.didt,dmdt:r.dmdt,dnodt:r.dnodt,domdt:r.domdt,del1:r.del1,del2:r.del2,del3:r.del3,xfact:r.xfact,xlamo:r.xlamo,xli:r.xli,xni:r.xni},_=xr($a);r.irez=_.irez,r.atime=_.atime,r.d2201=_.d2201,r.d2211=_.d2211,r.d3210=_.d3210,r.d3222=_.d3222,r.d4410=_.d4410,r.d4422=_.d4422,r.d5220=_.d5220,r.d5232=_.d5232,r.d5421=_.d5421,r.d5433=_.d5433,r.dedt=_.dedt,r.didt=_.didt,r.dmdt=_.dmdt,r.dnodt=_.dnodt,r.domdt=_.domdt,r.del1=_.del1,r.del2=_.del2,r.del3=_.del3,r.xfact=_.xfact,r.xlamo=_.xlamo,r.xli=_.xli,r.xni=_.xni}r.isimp!==1&&(H=r.cc1*r.cc1,r.d2=4*la*b*H,P=r.d2*b*r.cc1/3,r.d3=(17*la+g)*P,r.d4=.5*P*la*b*(221*la+31*g)*r.cc1,r.t3cof=r.d2+2*H,r.t4cof=.25*(3*r.d3+r.cc1*(12*r.d2+10*H)),r.t5cof=.2*(3*r.d4+12*r.cc1*r.d3+6*r.d2*r.d2+15*H*(2*r.d2+H)))}_0(r,0),r.init="n"}function k0(a,v){var o="i",d=0,e=a.substring(2,7),h=parseInt(a.substring(18,20),10),l=parseFloat(a.substring(20,32)),z=parseFloat(a.substring(33,43)),i=parseFloat("".concat(a.substring(44,45),".").concat(a.substring(45,50),"E").concat(a.substring(50,52))),u=parseFloat("".concat(a.substring(53,54),".").concat(a.substring(54,59),"E").concat(a.substring(59,61))),x=parseFloat(v.substring(8,16))*Ja,M=parseFloat(v.substring(17,25))*Ja,U=parseFloat(".".concat(v.substring(26,33).replace(/\s/g,"0"))),N=parseFloat(v.substring(34,42))*Ja,H=parseFloat(v.substring(43,51))*Ja,Q=parseFloat(v.substring(52,63))/I0,A=h<57?h+2e3:h+1900,f=P0(A,l),X=f.mon,E=f.day,L=f.hr,O=f.minute,t=f.sec,p=c0(A,X,E,L,O,t),s={error:d,satnum:e,epochyr:h,epochdays:l,ndot:z,nddot:i,bstar:u,inclo:x,nodeo:M,ecco:U,argpo:N,mo:H,no:Q,jdsatepoch:p};return U0(s,{opsmode:o,satn:s.satnum,epoch:s.jdsatepoch-24332815e-1,xbstar:s.bstar,xecco:s.ecco,xargpo:s.argpo,xinclo:s.inclo,xmo:s.mo,xno:s.no,xnodeo:s.nodeo}),s}function B0(a){var v=arguments.length>1&&arguments[1]!==void 0?arguments[1]:"i",o=0,d=a.NORAD_CAT_ID.toString(),e=new Date(a.EPOCH.endsWith("Z")?a.EPOCH:a.EPOCH+"Z"),h=e.getUTCFullYear(),l=Number(h.toString().slice(-2)),z=(e.valueOf()-new Date(Date.UTC(h,0,1,0,0,0)).valueOf())/(86400*1e3)+1,i=Number(a.MEAN_MOTION_DOT),u=Number(a.MEAN_MOTION_DDOT),x=Number(a.BSTAR),M=Number(a.INCLINATION)*Ja,U=Number(a.RA_OF_ASC_NODE)*Ja,N=Number(a.ECCENTRICITY),H=Number(a.ARG_OF_PERICENTER)*Ja,Q=Number(a.MEAN_ANOMALY)*Ja,A=Number(a.MEAN_MOTION)/I0,f=P0(h,z),X=f.mon,E=f.day,L=f.hr,O=f.minute,t=f.sec,p=c0(h,X,E,L,O,t),s={error:o,satnum:d,epochyr:l,epochdays:z,ndot:i,nddot:u,bstar:x,inclo:M,nodeo:U,ecco:N,argpo:H,mo:Q,no:A,jdsatepoch:p};return U0(s,{opsmode:v,satn:s.satnum,epoch:s.jdsatepoch-24332815e-1,xbstar:s.bstar,xecco:s.ecco,xargpo:s.argpo,xinclo:s.inclo,xmo:s.mo,xno:s.no,xnodeo:s.nodeo}),s}function Y0(a){for(var v=arguments.length,o=new Array(v>1?v-1:0),d=1;d<v;d++)o[d-1]=arguments[d];var e=c0.apply(void 0,o),h=(e-a.jdsatepoch)*dr;return _0(a,h)}function lr(a){var v=a.longitude,o=a.latitude,d=a.height,e=6378.137,h=6356.7523142,l=(e-h)/e,z=2*l-l*l,i=e/Math.sqrt(1-z*(Math.sin(o)*Math.sin(o))),u=(i+d)*Math.cos(o)*Math.cos(v),x=(i+d)*Math.cos(o)*Math.sin(v),M=(i*(1-z)+d)*Math.sin(o);return{x:u,y:x,z:M}}function H0(a,v){for(var o=6378.137,d=6356.7523142,e=Math.sqrt(a.x*a.x+a.y*a.y),h=(o-d)/o,l=2*h-h*h,z=Math.atan2(a.y,a.x)-v;z<-_a;)z+=j;for(;z>_a;)z-=j;for(var i=20,u=0,x=Math.atan2(a.z,Math.sqrt(a.x*a.x+a.y*a.y)),M;u++<i;)M=1/Math.sqrt(1-l*(Math.sin(x)*Math.sin(x))),x=Math.atan2(a.z+o*M*l*Math.sin(x),e);var U=e/Math.cos(x)-o*M;return{longitude:z,latitude:x,height:U}}function S0(a,v){var o=a.x*Math.cos(v)+a.y*Math.sin(v),d=a.x*-Math.sin(v)+a.y*Math.cos(v),e=a.z;return{x:o,y:d,z:e}}function zr(a,v){var o=a.longitude,d=a.latitude,e=lr(a),h=v.x-e.x,l=v.y-e.y,z=v.z-e.z,i=Math.sin(d)*Math.cos(o)*h+Math.sin(d)*Math.sin(o)*l-Math.cos(d)*z,u=-Math.sin(o)*h+Math.cos(o)*l,x=Math.cos(d)*Math.cos(o)*h+Math.cos(d)*Math.sin(o)*l+Math.sin(d)*z;return{topS:i,topE:u,topZ:x}}function fr(a){var v=a.topS,o=a.topE,d=a.topZ,e=Math.sqrt(v*v+o*o+d*d),h=Math.asin(d/e),l=Math.atan2(-o,v)+_a;return{azimuth:l,elevation:h,rangeSat:e}}function X0(a,v){var o=zr(a,v);return fr(o)}return er(Mr);})();
