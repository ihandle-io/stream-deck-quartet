'use strict';
// Hand-drawn 8 × 4 panoramas. Each scene has its own paint-server namespace,
// and a stable seed so the tiny lights never move between screen and hardware.
const cities=[
 {x:449,y:149,r:113,sky:['0b0737','481081','9e22ab','ef438e','ff8a69','ffcc89'],sun:['ffffb7','ffb652','ff5070','eb1182'],halo:'ff7143',hills:'b53e86',fog:'72328a',far:'49216f',mid:'21174e',ink:'0c0b30',rim:'fe6497',lamp:'ffbf6a',ice:'6fbcff',water:['813896','2a2070','08092a']},
 {x:551,y:151,r:121,sky:['091e46','1e497b','5b6b95','e5708d','ff9660','ffe484'],sun:['fffec4','ffda6d','ff9137','ff5848'],halo:'ff9826',hills:'bb5766',fog:'79476e',far:'42396a',mid:'13334e',ink:'081b36',rim:'ff8b67',lamp:'ffd077',ice:'66fdd5',water:['30999d','164964','07182d']},
 {x:247,y:151,r:119,sky:['030824','151056','371582','9c1985','fc316f','ff9755'],sun:['fff6bc','ff8f5f','ff426d','fa1968'],halo:'ff3459',hills:'8c206f',fog:'4d226a',far:'281c5c',mid:'101342',ink:'050924',rim:'ff4d8c',lamp:'ffb763',ice:'64c4ff',water:['aa237b','311457','040826']}
];
function cityArt(scene=0) {
 const i=((Math.trunc(scene)||0)%3+3)%3,p=cities[i], {x,y,r,far,mid,ink,rim,lamp,ice}=p;
 const tag='ag'+i,ref=n=>'url(#'+tag+n+')',round=n=>Math.round(n*10)/10;
 let seed=87341+i*889;
 const rand=n=>{seed=seed*16807%2147483647;return Math.floor(n*seed/2147483647)};
 let out='';
 const paint=c=>c.startsWith('url')?c:'#'+c;
 const alpha=a=>a<1?' opacity="'+a+'"':'';
 const shape=(d,c,a=1)=>{if(d)out+='<path d="'+d+'" fill="'+paint(c)+'"'+alpha(a)+'/>'};
 const line=(d,c,w=1,a=1)=>{if(d)out+='<path d="'+d+'" fill="none" stroke="'+paint(c)+'" stroke-width="'+w+'"'+alpha(a)+'/>'};
 const dot=(X,Y,R,c,a=1)=>{out+='<circle cx="'+X+'" cy="'+Y+'" r="'+R+'" fill="'+paint(c)+'"'+alpha(a)+'/>'};
 const rect=(X,Y,W,H,c,a=1)=>shape('M'+X+' '+Y+'h'+W+'v'+H+'h-'+W+'Z',c,a);
 const group=(X,Y,k=1)=>{out+='<g transform="translate('+X+' '+Y+') scale('+k+')">'};
 const end=()=>{out+='</g>'};
 const stops=(colors)=>colors.map((c,j)=>'<stop offset="'+round(100*j/(colors.length-1))+'%" stop-color="#'+c+'"/>').join('');
 const grad=(id,colors,a,b)=>'<linearGradient id="'+tag+id+'" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="'+a+'" y2="'+b+'">'+stops(colors)+'</linearGradient>';
 out='<defs>'+grad('sky',p.sky,0,259)+grad('sun',p.sun,y-r,y+r)+grad('water',p.water,315,401)
   +'<radialGradient id="'+tag+'halo"><stop stop-color="#'+p.halo+'"/><stop offset="44%" stop-color="#'+p.halo+'" stop-opacity=".85"/><stop offset="100%" stop-color="#'+p.halo+'" stop-opacity="0"/></radialGradient></defs>';
 rect(0,0,800,400,ref('sky'));
 dot(x,y,272,ref('halo'));
 // Scattered stars and meteor trails.
 let a='',b='';
 for(let k=0;k<57;k++){
  const X=6+rand(788),Y=4+rand(136);
  if(k%8===0)b+='M'+X+' '+Y+'l.9 3 3 .9-3 .8-.9 3-.8-3-3-.8 3-.9Z';
  else a+='M'+X+' '+Y+'h'+(k%4===0?2.3:1.55);
 }
 line(a,'ffedc8',1.6,.89);shape(b,'fff7db',.92);
 for(const [X,Y,L] of [[[45,74,60],[567,92,126],[703,63,38]],[[45,92,100],[384,58,66],[695,52,48]],[[39,68,70],[357,98,120],[489,66,50]]][i]){
  shape('M'+X+' '+Y+'l'+L+' -'+Math.round(L*.54)+'L'+(X+2)+' '+(Y+2)+'Z','ffe2df',.57);dot(X,Y,1.8,'fff7ea');
 }
 // One circular outline, interrupted by increasingly broad bands of sky.
 let stripes='';
 const edge=t=>round(Math.sqrt(Math.max(0,r*r-t*t)));
 let upper=-r,lower=-13,n=0;
 while(upper<r){
  const A=edge(upper),B=edge(lower),arc='A'+r+' '+r+' 0 0 1 ';
  stripes+='M'+round(x-A)+' '+(y+upper)+'H'+round(x+A)+arc+round(x+B)+' '+(y+lower)+'H'+round(x-B)+arc+round(x-A)+' '+(y+upper)+'Z';
  upper=lower+2+n;lower=Math.min(r,upper+Math.max(3,14-n));n++;
 }
 shape(stripes,ref('sun'));
 // Thin horizontal clouds taper into the afterlight.
 a='';b='';
 for(let k=0;k<21;k++){
  const X=rand(920)-110,Y=102+rand(120),L=36+rand(175);
  if(Math.abs(X+L/2-x)<r*.83&&Y<185)continue;
  if(k%2)a+='M'+X+' '+Y+'l'+L+' -2h-'+Math.round(L*.44)+'l-20-4-21 4Z';
  else b+='M'+X+' '+Y+'l'+L+' -1-54 4Z';
 }
 shape(a,rim,.35);shape(b,lamp,.34);
 if(i===1){
  shape('M0 179L91 166L125 180L194 166L213 173L252 167L281 179L305 185L343 182L397 190L454 184L503 192L548 177L572 178L603 159L638 178L682 152L726 160L800 138V319H0Z',p.hills,.53);
  shape('M0 196L78 172L156 202L222 187L295 209L372 189L462 219L494 207L539 200L629 178L680 185L770 161L800 168V311H0Z',far,.27);
 }
 // Facades are combined into paths by depth and color.
 function band(base,height,width,color,fraction,windows){
  let X=-10,d='M-10 '+base,s='',lights=['',''];
  while(X<800){
   const W=Math.round(width*.48)+rand(width),H=height+rand(fraction),Y=base-H;
   d+='V'+Y;
   if(rand(3)===0){
    const roof=4+rand(8);
    if(W>8)d+='h3v-'+roof+'h'+(W-7)+'v'+roof+'h3';
    else d+='h'+(W-1);
   }else d+='h'+(W-1);
   if(W>14&&rand(3)===1)s+='M'+(X+7)+' '+Y+'v-'+(8+rand(20));
   if(windows)for(let k=0;k<Math.floor(H/12);k++) {
    const j=rand(2);
    const u=X+3+rand(W-9),v=Y+6+rand(H-8),w=2+rand(W>25?9:4);
    if(v<(i===1?288:312))lights[j]+='M'+u+' '+v+'h'+w;
   }
   X+=W-1;
  }
  shape(d+'V'+base+'Z',color);line(s,color,1.4);
  line(lights[0],lamp,1.8,.87);line(lights[1],ice,1.7,.67);
 }
 band(269,34,13,p.fog,49,false);
 band(303,55,20,far,67,false);
 // Recessed windows with two rows of light along the crown.
 function tower(X,Y,W,color,light,offset=0){
  rect(X,Y,W,314-Y,color);
  shape('M'+X+' '+Y+'h'+W+'v3h-'+(W-3)+'v'+(312-Y)+'h-3Z',light,.63);
  rect(X+5,Y-8,W-11,8,color);
  let d='',s='';
  for(let yy=Y+10;yy<296;yy+=8){
   if(rand(4)===1)s+='M'+(X+6)+' '+yy+'h'+(W-10);
   else if(rand(3)>0)d+='M'+(X+6+rand(W-12))+' '+yy+'h4';
  }
  line(d,light,2.1,.88);line(s,light,1.3,.57);
  if(offset)line('M'+(X+W-8)+' '+Y+'v-'+offset,color,2);
 }
 if(i===0){
  // Berlin Cathedral and the twin spires of the Nikolaiviertel.
  shape('M38 278V207H41Q44 196 48 207H52V228H59V206Q59 189 77 179V169L82 160L87 169V179Q105 189 105 206V228H113V207Q119 191 125 207V280ZM697 285V226L706 183L715 226V235H720V223L730 173L740 223V285Z',mid);
  line('M82 162V149M78 154H86M45 204V191M119 204V191M61 207H103M60 226H104',ink,2);
  line('M67 212V222M77 212V222M87 212V222M97 212V222',lamp,3);
  line('M81 181Q72 193 73 204M87 181Q94 192 94 204',rim,1.5);
  tower(145,176,35,mid,rim,27);tower(747,153,39,mid,ice,23);
  tower(631,193,35,mid,rim);
  // Fernsehturm. A warm edge on the shaft, a cut-metal sphere and red mast.
  shape('M237 318L248 151H257L268 318Z',ink);
  shape('M256 155L266 311H261L254 155Z',rim,.77);
  line('M252 131V16',ink,3);line('M252 95V43',ink,5);
  line('M252 30v7m0 7v7m0 7v7m0 7v7m0 7v7',rim,4);
  rect(245,104,14,31,ink);rect(241,114,22,4,ink);rect(243,96,18,4,ink);
  dot(252,144,24,ink);dot(252,144,21,far);
  shape('M252 123A21 21 0 0 1 270 155Q277 136 252 123',lamp);
  shape('M228 140H276V148H228ZM231 154H273Q252 182 231 154Z',ink);
  line('M232 144h7m3 0h4m3 0h4m3 0h6m3 0h7',lamp,2.6);
  dot(252,15,2.6,'fffad1');
 }
 if(i===1){
  tower(43,168,41,mid,rim);tower(138,135,36,mid,ice,23);
  tower(181,156,22,mid,rim);tower(221,199,50,mid,lamp);
  tower(412,183,28,mid,rim);tower(651,144,41,mid,ice);
  tower(711,174,43,mid,rim);tower(757,136,28,mid,lamp,37);
 }
 if(i===2){
  tower(47,141,34,mid,ice,20);tower(362,166,43,mid,rim);
  tower(497,150,44,mid,rim,21);tower(555,203,51,mid,ice);
  tower(718,159,29,mid,rim,20);tower(763,118,37,mid,ice);
  // Chrysler Building stainless-steel crown.
  shape('M423 304V174H429V149H433Q428 124 442 118L449 68L456 118Q470 124 465 149H469V174H475V304Z',mid);
  line('M449 66V106M432 149Q449 117 466 149M433 140Q449 107 465 140M436 128Q449 105 462 128M430 161Q449 129 468 161M429 172Q449 141 469 172',ice,2);
  line('M432 177V229M438 172V243M446 168V259M453 168V244M462 173V237',rim,2,.77);
  // Empire State Building. Bronze setbacks and a glowing antenna.
  shape('M604 317V200H611V128H618V115H625V80H632V74H639V60H645V38H651V60H657V74H663V80H670V115H677V128H684V200H691V317Z',ink);
  shape('M612 128H618V115H625V80H641L635 90V120H627V136H620V218H612ZM655 83H665V112H655Z',far);
  line('M648 40V8',ice,2.2);dot(648,9,2.8,'fff2ac');
  line('M638 69H658M633 76H663M627 84H669M627 91H669M627 101H669M621 119H674',rim,3);
  line('M632 106V113M640 86V114M649 86V114M659 86V114M666 105V114',lamp,2.5);
  let lights='';
  for(let X=617;X<683;X+=7)for(let Y=136;Y<256;Y+=9)if(rand(4))lights+='M'+X+' '+Y+'v5';
  line(lights,lamp,2,.86);
  line('M635 128V248M650 128V284M664 128V231',ice,1.5,.75);
 }
 band(317,34,34,mid,52,true);
 band(322,18,46,ink,39,true);
 // River glow: offset shards of sunlight and broken trails of city lights.
 const shore=i===1?334:320;
 rect(0,shore,800,400-shore,ref('water'));
 let glints=['','','',''];
 for(let k=0;k<86;k++){
  const j=k%4,Y=shore+rand(399-shore),W=5+rand(36);
  const X=j<2?x-94+rand(161):rand(800);
  glints[j]+='M'+X+' '+Y+'h'+W;
 }
 line(glints[0],rim,3,.72);line(glints[1],lamp,2,.74);line(glints[2],ice,1.8,.59);line(glints[3],far,3.8,.8);
 a='';b='';
 for(let j=0;j<7;j++){
  const X=rand(771),spark='M'+X+' '+(shore+2)+'h23m-19 4h15m-12 5h8m-11 5h14m-8 9h6m-10 9h7';
  if(j%2)a+=spark;else b+=spark;
 }
 line(a,lamp,2.2,.7);line(b,ice,2.2,.7);
 if(i===0){
  // Bridge over the Spree, with separate arches cut into the glowing river.
  shape('M0 313H800V346H684Q608 305 532 346H494Q409 302 324 346H288Q208 306 128 346H97Q44 315 0 345Z',ink);
  line('M0 315H800M0 310H800',rim,1.3,.68);
  a='';b='';
  for(let X=25;X<800;X+=80){a+='M'+X+' 313v-22';b+='M'+X+' 291v4'}
  line(a,ink,2);line(b,lamp,4);
  // Brandenburg Gate with a miniature Quadriga silhouetted over the cornice.
  out+='<ellipse cx="552" cy="274" rx="142" ry="49" fill="'+ref('halo')+'" opacity=".45"/>';
  line('M429 305H673M446 300H659',lamp,1.3,.61);
  shape('M427 252H466V237H647V252H677V261H430ZM443 250H663L652 258H454ZM456 234H649L655 227H451ZM464 237H644V231H464Z',ink);
  rect(447,249,217,9,ink);
  for(let X=466;X<=641;X+=35){
   shape('M'+(X-9)+' 258h18v6h-3l1 39h4v8h-22v-8h4l1-39h-3Z',ink);
   line('M'+(X-5)+' 265v36m-3 1h16m-16-39h16',rim,1.8,.89);
  }
  line('M459 240H644M462 247H644M453 255H654',rim,1.6,.77);
  shape('M518 228L523 214L527 212L531 222L535 210L539 209L543 221L547 213L539 203L552 209L565 203L557 213L561 221L565 209L569 210L573 222L577 212L581 214L586 228Z',ink);
  dot(552,204,3,ink);
  line('M0 375H84M764 370H800M0 382H42M660 395H800',ink,5);
  line('M41 337h11m-20 5h14m-11 5h18M266 341h17m-12 5h20m-16 7h6M597 337h23m-16 6h9m-17 9h19M731 349h24m-20 6h11',rim,2,.75);
 }
 if(i===1){
  // Octávio Frias de Oliveira bridge, twin curved carriageways and X pylon.
  shape('M0 304L145 289L257 319L309 310L419 316L460 306L623 317L800 284V338H0Z',ink);
  let cables='',shade='';
  for(let n=0;n<16;n++){
   const L=-23+n*18,R=825-n*24,T=66+n*6;
   cables+='M333 '+T+'L'+L+' '+Math.round(235+.091*L+.000065*L*L)+'M370 '+T+'L'+R+' '+Math.round(235+.091*R+.000065*R*R);
   shade+='M334 '+(T+17)+'L'+L+' '+Math.round(310-L*.16+.0001*L*L)+'M368 '+(T+17)+'L'+R+' '+Math.round(310-R*.16+.0001*R*R);
  }
  line(shade,ink,1.15,.84);line(cables,'ffdda5',1.4,.93);
  shape('M0 310Q350 251 800 248V259Q410 262 0 328Z',ink);
  line('M0 311Q350 250 800 249',ice,3);
  shape('M261 347Q327 208 360 44L380 40Q345 213 300 347ZM319 40L338 44Q370 222 442 347H403Q349 229 319 40Z',ink);
  line('M291 343Q342 208 375 41M435 344Q369 218 336 46',ice,4);
  line('M264 344Q327 202 362 45M321 42Q351 234 408 344',rim,3);
  dot(329,40,2.8,lamp);dot(370,40,2.8,lamp);
  shape('M0 233Q449 274 800 346V362Q432 287 0 249Z',ink);
  line('M0 233Q449 274 800 346',lamp,2.7);line('M0 242Q449 283 800 355',rim,2,.72);
  a='';b='';
  for(let X=29;X<700;X+=61){
   const Y=Math.round(234+.088*X+.000065*X*X);
   a+='M'+X+' '+Y+'v-12h6';b+='M'+(X+4)+' '+(Y-12)+'h5';
  }
  line(a,ink,1.6);line(b,ice,3);
  shape('M0 293L171 323L288 352L101 356L0 396ZM800 275L576 344L732 366L800 384Z',ink);
  shape('M0 308V277q19-15 32 0q28-12 37 10q22-16 31 9q20-16 29 7q16-10 34 8L201 333H0ZM800 319V264q-24-15-41 9q-17-12-29 7q-25-14-31 13q-19-9-33 10q-12-11-29 9L595 341Z',ink);
  line('M14 314l33-6m6-2 17-3M740 302l24-6 10 1M71 331l30-6M137 342l21 3M661 340l31-5m13-3 17-3M20 357l36-5M750 347l24-4',ice,2,.45);
  const palms='M-6 97Q9 40 0 0Q15 23 5 97ZM0 0Q-42-32-82 13L-48 5L-51 11L-28 4L-32 10L0 3Q-43 1-52 47L-27 21L-32 33L-13 13L-12 18L1 3Q28 9 44 48L42 34L56 48Q40 4 5 1L41 6L34 2L58 7L53 1L86 13Q46-20 1-3Q21-33 58-26Q27-44-1-12Q-18-56-48-50Q-14-31 0 0Z';
  for(const [X,Y,k] of [[22,216,1.16],[92,265,.83],[757,215,1.2],[674,284,.65]]){
   group(X,Y,k);shape(palms,ink);
   line('M3-5Q23-30 47-27M8-4Q42-13 68 4M-5-7Q-19-32-37-43',ice,1.45,.52);
   end();
  }
 }
 if(i===2){
  // Brooklyn Bridge: pointed stone vaults, fan stays and suspension cables.
  const cables='M-9 206Q62 199 110 155M185 155Q352 285 675 269Q735 262 801 232';
  line(cables,ink,5);
  line('M185 161Q352 294 675 276Q735 270 801 240',ink,2);
  a='';b='';
  for(let j=0;j<30;j++){
   const t=(j+1)/31, X=Math.round(185+334*t+156*t*t),Y=Math.round(155+260*t-146*t*t);
   a+='M'+X+' '+Y+'V'+Math.round(317-.046*X);
  }
  a+='M16 202V316M36 197V316M56 190V315M76 179V315M96 167V315M690 267V286M708 263V285M726 259V284M744 254V283M762 247V283M780 240V282';
  for(let j=0;j<11;j++){
   b+='M182 168L'+(237+j*22)+' '+(308-j)+'M119 168L'+(8+j*9)+' 317';
  }
  line(a,ink,1.5);line(b,mid,1.5);
  shape('M0 314L800 278V290L0 334Z',ink);
  line('M0 313L800 277',lamp,2.5);line('M0 322L800 284',rim,1.5);
  shape('M99 361V178H104V154H123V162H140V154H155V162H171V154H191V179H196V361H174V242Q174 217 162 207Q151 217 151 242V361H141V242Q141 217 130 207Q118 217 118 242V361ZM89 354H208V368H89Z',ink);
  line('M106 181H192M105 189H193M108 195H190M193 195V315M149 293V236Q149 214 162 204M116 290V236Q116 213 129 204',rim,1.8,.85);
  line('M103 153H123M141 153H156M171 153H191',lamp,1.8);
  shape('M146 164V128L150 129V163ZM149 129L171 135L149 140Z',ink);
  line('M0 383H81M639 395H789M91 376H223',ink,5);
 }
 return out;
}
module.exports=cityArt;
module.exports.cityArt=cityArt;
