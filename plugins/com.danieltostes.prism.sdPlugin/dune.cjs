// Passage. All shapes, including the caravan, are cut directly in SVG.
module.exports = function ({rnd,p,detail=5,phase=0}) {
  const [paper,ink,red,sand,blue,rose]=p, disc=red==="#2A2B2F"?rose:red, tau=2*Math.PI, t=tau*phase/16
  const r=(a,b)=>a+(b-a)*rnd(), f=x=>+x.toFixed(1), pt=(x,y)=>f(x)+','+f(y)
  const mix=(a,b,s)=>a.map((v,i)=>v+(b[i]-v)*s)
  const point=([a,b,c,d],s)=>mix(mix(mix(a,b,s),mix(b,c,s),s),mix(mix(b,c,s),mix(c,d,s),s),s)
  const bez=q=>'M'+pt(...q[0])+'C'+q.slice(1).map(a=>pt(...a)).join(' ')
  let svg='<rect width="800" height="400" fill="'+paper+'"/><g'+(rnd()<.5?' transform="translate(800 0) scale(-1 1)"':'')+'>'
  const path=(color,d,alpha=1)=>svg+='<path fill="'+color+'"'+(alpha===1?'':' opacity="'+alpha+'"')+' d="'+d+'"/>'
  // Graded cuts across a single solar disc.
  const R=f(r(58,116)+detail*2), X=r(258,454)+47*Math.sin(t), Y=R+r(20,54)-15*Math.cos(t)
  const chord=(a,b)=>{
    const l=Math.sqrt(Math.max(0,R*R-a*a)), m=Math.sqrt(Math.max(0,R*R-b*b))
    const arc='A'+R+' '+R+' 0 0 1 '
    return 'M'+pt(X+l,Y+a)+arc+pt(X+m,Y+b)+'H'+f(X-m)+arc+pt(X-l,Y+a)+'Z'
  }
  let y=-R*.27
  path(disc,chord(-R,y))
  for(let i=0,n=7+detail;i<n;i++){
    let h=1.27*R/n
    path(disc,chord(y+h*(.07+.55*i/n),y+h))
    y+=h
  }
  // Wisps of haze drawn like flat lacquer inlay.
  for(let i=0;i<3+detail/2;i++){
    let u=(i%2?r(610,818):r(-12,169))+24*Math.sin(t+i), v=r(28,158), w=r(56,162)
    let d=''
    for(let k=0;k<4;k++) {
      let x=u+r(-.55,.55)*w, a=r(.34,1)*w, h=r(.7,3)
      d+='M'+pt(x-a,v)+'q'+pt(a*.85,-h*1.25)+' '+pt(2*a,0)+'q'+pt(-a*.75,h)+' '+pt(-2*a,0)
      v+=h+1.6
    }
    path(i%3?sand:rose,d,.52)
  }
  const ridge=r(179,211)
  let d='M-10,250'
  for(let i=-5;i<=825;i+=10) d+='L'+pt(i,ridge+r(3,10)-Math.cos(i*.064)*3-Math.cos(i*.029)*6)
  path(sand,d+'V320H-10Z',.58)
  // Basalt spires taper into crags. Keep open air behind the riders.
  function mesa(x,y,w,h,shade) {
    const s=(a,b)=>pt(x+w*a,y-h*b), top=r(.25,.68), end=top+r(.05,.15)
    let outline='M'+s(0,0), edge=''
    for(let k=0;k<9;k++) outline+='L'+s(top*k/9,k*.063+r(-.02,.04))
    outline+='L'+s(top,.6)+'L'+s(top+.016,.94)+'L'+s(top+.033,1)+'L'+s(end,.99)
    let face='M'+s(end,.99)
    for(let k=0;k<4;k++){
      let m=end+k*.022, j=.95-k*.13
      edge+='L'+s(m,j)+'L'+s(m+.012,j)+'L'+s(m+.015,j-.13)
      face+='L'+s(m-.02,j-.14)+'L'+s(m-.005,j-.11)
    }
    for(let i=1;i<=9;i++) edge+='L'+s(end+.081+(1-end-.081)*i/9,.43-i*.046+r(-.025,.02))
    path(blue,outline+edge+'V275H'+f(x)+'Z',shade)
    path(ink,face+'L'+s(end-.12,0)+'L'+s(1,0)+edge.split('L').slice(1).reverse().map(v=>'L'+v).join('')+'Z',shade*.4)
  }
  for(const x of [r(-25,38),r(100,185),r(595,659),r(679,752)]) {
    let a=r(40,119)
    mesa(x,ridge+15,r(90,203),a,.72)
    mesa(x+r(-35,14),ridge+19,r(40,74),a*r(.49,.87),.85)
  }
  // Curving single-ended, tapered cuts along a cubic.
  function cut(q,color,h,opacity=1){
    const lower=q.map(([x,y],i)=>[x,y+(i==1?1.7:i==2?.85:0)*h]).reverse()
    path(color,bez(q)+bez(lower).slice(bez(lower).indexOf('C'))+'Z',opacity)
  }
  const mass=(q,c)=>path(c,bez(q)+'V435H'+f(q[0][0])+'Z')
  const crest=r(58,226), sea=ridge+9
  mass([[-5,sea-15],[crest,sea-65],[crest,sea+26],[805,sea-12]],sand)
  mass([[-5,sea+32],[crest,sea-73],[crest+106,sea+48],[805,sea-5]],red)
  mass([[-5,sea-3],[crest,sea+20],[crest+333,sea+38],[805,sea-30]],paper)
  // A windward slope and a steep slip face, parted by a curling knife edge.
  const px=r(420,564), py=r(128,197), lx=px-r(79,170)
  const slope=[[-50,295],[px*.5,259],[lx,py+5],[px,py]]
  const back=[[px,py],[px+56,py],[px+74,py+r(61,96)],[860,py+r(42,82)]]
  const foot=r(237,530), seam=[[px,py],[px-r(58,150),py+27],[px+r(50,191),py+81],[foot,374]]
  const reverse=q=>bez(q.slice().reverse()).split('C')[1]
  path(sand,bez(slope)+'C'+bez(seam).split('C')[1]+'V430H-50Z')
  path(red,bez(back)+'V430H'+f(foot)+'V374C'+reverse(seam)+'Z')
  cut(slope,paper,7)
  cut(back,sand,2.4)
  for(let k=1;k<=detail+3;k++){
    const u=k/(detail+4)
    cut([[px-38-68*u,py+12+130*u],[px-156,py+17+117*u],[px*.44,269+86*u],[49,290+61*u]],paper,r(.55,2.6),.54)
    cut([[px+12+27*u,py+6+156*u],[px+71,py+36+104*u],[px+132,py+114+41*u],[791,py+66+122*u]],ink,r(.5,2.1),.31)
  }
  // Tiny train of pack camels and a guide at the summit.
  const camel='M0 0L1 -8L-1 -13L2 -18L5 -17Q7 -18 9 -23Q11 -25 13 -21Q15 -16 19 -16Q21 -16 23 -21L25 -26L30 -25L31 -23L28 -22L27 -23L25 -15Q23 -9 19 -10L17 -8L21 -1L22 0H19L15 -7L14 -10H12L10 -5L11 0H9L8 -6L9 -10L5 -10L8 -2L7 0H6L5 -4L2 -8L1 0ZM2 -17Q-1 -16 -2 -9L-4 -9Q-3 -17 2 -17'
  const rider='M9 -19L11 -26Q9 -28 11 -30Q15 -31 14 -27L13 -26L15 -23L18 -22L19 -21L14 -21L16 -17H8Z'
  const guide='M-3 0L-1 -6L-4 -6L-1 -16Q-3 -21 1 -20Q4 -19 2 -16L3 -12L7 -13L7 -12L3 -10L4 -6H2L4 0H3L0 -5L-2 0ZM7 0L6 -16H7L8 0Z'
  const train=1+Math.ceil(detail/3), scale=r(.49,.85)
  for(let i=0;i<=train;i++){
    let u=.913+.036*Math.sin(t)
    const target=point(slope,u)[0]-i*scale*40
    while(point(slope,u)[0]>target)u-=.002
    let [x,y]=point(slope,u), [xx,yy]=point(slope,u+.002)
    svg+='<g transform="translate('+pt(x,y)+') rotate('+f(Math.atan2(yy-y,xx-x)*180/Math.PI)+') scale('+scale.toFixed(2)+')">'
    path(ink,i?camel+(i%2?rider:''):guide)
    if(i) path(red,'M6 -18L15 -18L15 -13L6 -14Z')
    svg+='</g>'
  }
  const bx=X+r(21,101), by=Y-r(27,65)
  for(let i=0;i<2+Math.floor(detail/2);i++){
    let x=bx+i*18, y=by+r(-12,18)+5*Math.sin(t+i), w=r(4,12)
    path(ink,'M'+pt(x-w,y-w*.5)+'q'+pt(.6*w,0)+' '+pt(w,w*.34)+'q'+pt(.28*w,-.52*w)+' '+pt(.93*w,-.59*w)+'q'+pt(-w*.6,.41*w)+' '+pt(-.91*w,w*.87)+'Z')
  }
  // Two overlapping foreground folds, with lines carved into the dark plate.
  let a=r(184,299), b=r(207,319)
  const near=[[-20,a],[r(52,220),a-42],[r(151,290),369],[680,331]]
  mass(near,red)
  cut(near,paper,4)
  const curl=[[-10,a+12],[near[1][0],a-32],[near[2][0],387],[693,330]]
  mass(curl,blue)
  for(let j=0;j<detail;j++){
    const m=j/detail
    cut([[-8,a+16+84*m],[near[1][0],a-9+77*m],[near[2][0],367+42*m],[488,354+16*m]],ink,1+3*m,.74)
  }
  const base=[[-20,405],[401,400],[532,b-43],[830,b]]
  mass(base,ink)
  cut(base,sand,6)
  for(let i=0;i<detail+4;i++){
    const m=(i+1)/(detail+5), h=129*m*m+9
    cut([[118+m*280,398+18*m],[467,366+h*1.4],[573,b-34+h],[830,b+h]],blue,r(1,4.7),.86)
  }
  // Broken ink on the last ridge, thinning as the wind carries it.
  for(const [q,color] of [[base,blue],[curl,ink]]) {
    let flecks=''
    for(let i=0;i<60+detail*14;i++) {
      const u=r(.06,.97), [x,y]=point(q,u), [xx,yy]=point(q,u+.002)
      const width=r(.6,3)
      flecks+='M'+pt(x,y+7+Math.pow(rnd(),2)*34)+'l'+pt(width,width*(yy-y)/(xx-x))+'v'+f(r(.5,1.3))+'z'
    }
    path(color,flecks,.75)
  }
  return svg+'</g>'
}
