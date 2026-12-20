'use strict';
// BLOOM · a garden in six spot colors. All geometry is in the image plane.
// Stems, cut leaves and discs print first. Flower heads overprint the foliage.
module.exports=function bloom({rnd,p,detail=5,phase=0}){
  const [paper,ink]=p,colors=p.slice(2),tau=Math.PI*2,theta=phase*tau/16;
  const rand=(a,b)=>a+(b-a)*rnd(),num=n=>Math.round(n*10)/10;
  const pick=a=>a[Math.floor(rnd()*a.length)],sgn=()=>rnd()<.5?1:-1;
  const shuffle=a=>{for(let n=a.length-1;n>0;n--){let j=Math.floor((n+1)*rnd());[a[n],a[j]]=[a[j],a[n]]}return a};
  const {sin,cos}=Math,move=(x,y)=>num(x)+' '+num(y);
  let out='<path fill="'+paper+'" d="M0 0H800V400H0Z"/>';
  const path=(d,c)=>{out+='<path fill="'+c+'" d="'+d+'"/>'};
  const line=(d,c,w=1)=>{out+='<path fill="none" stroke="'+c+'" stroke-linecap="round" stroke-width="'+num(w)+'" d="'+d+'"/>'};
  const dot=(x,y,r,c)=>{out+='<circle cx="'+num(x)+'" cy="'+num(y)+'" r="'+num(r)+'" fill="'+c+'"/>'};
  const group=(x,y,a=0,w=1,h=w)=>{out+='<g transform="translate('+move(x,y)+') rotate('+num(a)+') scale('+Math.round(w*1000)/1000+' '+Math.round(h*1000)/1000+')">'};
  const end=()=>{out+='</g>'};
  const wave=(x,y)=>sin(theta+x*.013+y*.021);
  const depth=detail/8;
  // Each plan is a bouquet with a complete central square and two wings.
  const plan=pick([
    [[355,134,115],[524,221,77],[503,61,45],[241,260,52],[139,111,74],[662,105,79],[770,246,64],[11,217,72]],
    [[420,182,117],[264,95,75],[565,66,54],[259,268,50],[97,191,94],[687,218,101],[727,49,42],[103,22,44]],
    [[458,108,117],[272,199,91],[561,257,58],[280,39,39],[655,142,75],[104,91,81],[37,275,71],[791,79,63]],
    [[339,199,126],[519,98,84],[285,40,44],[523,282,57],[131,146,101],[717,161,96],[21,278,56],[645,22,46]],
    [[387,103,105],[525,237,90],[258,226,76],[553,55,47],[114,89,92],[697,116,88],[66,280,64],[772,282,63]]
  ]);
  const order=shuffle([0,1,2,3]),color=n=>colors[order[(n+4)%4]];
  out+=rnd()<.5?'<g transform="translate(800 0) scale(-1 1)">':'<g>';
  const species=shuffle([0,1,2,3,4]);
  const plants=plan.map(([X,Y,R],i)=>{
    const x=X+rand(-9,9),y=Y+rand(-12,10),size=R*rand(.95,1.05),r=size*(1.09-.155*depth);
    const dir=sgn(),root=x+dir*rand(20,93),tilt=rand(-23,23);
    return {cx:x,cy:y,size,x:x+7*wave(x,y),y:y+4*cos(theta+x/101),r,root,tilt:tilt+7*wave(y,x),
      i,dir,code:i<2?species[i]:i<4?pick([5,2,4]):species[(i-2)%5],a:color([0,1,3,2,2,3,0,1][i]),b:color([1,3,0,1,0,2,2,3][i])};
  });
  // Small marks fill pockets of sky without touching flower heads.
  const clear=[];
  for(let i=0;i<80;i++){
    const x=rand(7,793),y=rand(7,234),r=rand(3,14);
    if(clear.length>=25||plants.some(f=>Math.hypot(f.cx-x,f.cy-y)<f.size*1.07+r+3)||clear.some(f=>Math.hypot(f.x-x,f.y-y)<30+r))continue;
    clear.push({x,y});
    const c=pick([ink,ink,color(3),color(1),color(2)]);
    const a=rand(-30,30)+wave(x,y)*16;
    if(clear.length>5+detail*2)continue;
    if(r>9){
      group(x,y,a,r/10);
      path('M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12',c);end();
    }else dot(x,y,r*.79,c);
  }
  // Split leaves. Their local x-axis runs from stalk to point.
  function leaf(x,y,angle,w,h,c,alt,code,visible=true){
    const veins=rnd();
    if(!visible)return;
    group(x,y,angle,w/100,h/100);
    const cuts=[
      ['M0 0C11-46 54-57 100 0C74 25 31 69 0 0','M0 0Q44 13 100 0C74 25 31 69 0 0'],
      ['M0 0Q44-51 100-20Q52 42 0 0','M0 0Q49 0 100-20Q52 42 0 0'],
      ['M0 0C-1-36 35-45 47-31C58-54 93-47 100-13C91 21 65 34 48 25C37 45 4 41 0 0','M0 0Q51 2 100-13C91 21 65 34 48 25C37 45 4 41 0 0']
    ];
    const [leaf,half]=cuts[code];path(leaf,c);
    if(alt!==c)path(half,alt);
    if(veins<.46+.33*depth){
      const d=[
        'M8 3Q41 13 85 3M28 6L20-10M43 7L35-23M58 6L54-24M72 5L70-16',
        'M8 0Q51-1 85-15M33-3L26-13M46-5L42-19M61-8L59-22',
        'M7 0Q51 3 92-12M23 0L13-16M38-1L32-24M54-3L53-18M70-7L72-30'
      ][code];
      line(d,c===ink?paper:ink,1.85);
    }
    end();
  }
  // Reeds alternate pairs of blades along a curved spine.
  function spray(x,y,angle,w,c,tips){
    group(x,y,angle,w/100);
    line('M0 0Q33-10 101 0',c,2.4);
    let d='';
    const n=4+Math.floor(detail/2);
    for(let i=0;i<n;i++){
      const u=i/n,X=num(15+77*u),Y=num(-4*sin(u*3)),H=num(34-18*u);
      for(const s of [-1,1])d+='M'+move(X,Y)+'q6 '+num(s*H*.84)+' 18 '+num(s*H)+'q-1 '+num(-s*H*.74)+'-18 '+num(-s*H);
    }
    path(d,c);dot(103,0,5,tips);end();
  }
  for(const [x,y,a,w] of [[-18,366,-73,155],[191,410,-116,176],[281,413,-105,127],[375,411,-112,206],[617,419,-81,236],[748,406,-69,226]]){
    spray(x,y,a+wave(x,y)*6,w*rand(.88,1.17),pick([ink,color(2),color(3)]),color(0));
  }
  for(const f of plants){
    const {x,y,r,root,dir,i}=f,c=ink;
    const bend=(x+root)/2-dir*rand(39,112),Y=440,L=Y-y;
    line('M'+move(root,Y)+'Q'+move(bend,(Y+y)/2)+' '+move(x,y),c,Math.max(4,r*.068));
    const n=(i<2?3:2)+(detail>5?1:0)-(detail===1?1:0);
    for(let k=0;k<4;k++){
      const t=r*.7/L+(.9-r*.7/L)*(k+.5)/n,u=1-t;
      const X=x*u*u+2*bend*u*t+root*t*t,yp=y+L*t,side=k%2?-dir:dir;
      const l=rand(82,151)*(i<2?1:.86);
      const base=pick([ink,ink,color(2),color(3)]),other=base===ink?pick([ink,color(1),color(2),color(3)]):ink;
      leaf(X,yp,(side===1?0:180)-side*(rand(12,65)+wave(X,yp)*5),l,l*side*rand(.61,1.1),base,other,pick([0,0,1,2]),k<n);
    }
  }
  // Winding foliage grows through the lower border.
  for(let i=0;i<8;i++){
    const x=100*i+rand(12,88),y=rand(406,443),a=rand(-136,-42)+wave(x,y)*7;
    const h=rand(100,166),c=pick([ink,ink,color(2),color(3)]);
    if(i%3===0)spray(x,y,a,h,c,color(1));
    else leaf(x,y,a,h,h*.91,c,pick([ink,color(0),color(1)]),pick([0,1,2]));
  }
  // Polar cut-paper lobes. Bézier tangents vary by cultivar.
  function ray(angle,r){return move(sin(angle)*r,-cos(angle)*r)}
  function flower(f){
    const {x,y,r,tilt,dir,code,a,b}=f;
    const small=f.size<65;
    group(x,y,tilt,r*dir/100,r/100);
    if(code===5){
      // A three-piece tulip, with pale stamens.
      path('M-87-60Q-24-56 0 2Q7-65 74-88Q97 55 0 80Q-79 74-87-60',b);
      path('M0-104Q-82-9 0 72Q71-17 0-104',a);
      path('M-91-69Q-26-31 6 29Q27-30 86-47Q77 68 0 81Q-95 65-91-69',a);
      path('M-91-69Q-25-30 6 29L0 81Q-95 65-91-69',b);
      line('M0 35L0-27M-6 34L-20-10M6 34L23-10',ink,3.8);
      for(const [X,Y] of [[0,-26],[-20,-10],[23,-10]])dot(X,Y,6,paper);
      end();return;
    }
    const n=[6,11,8,7,13][code]+Math.floor(rand(0,3))+(code===4?Math.floor(detail/2):0);
    const arc=tau/n,twist=rand(-.14,.14)+.13*sin(theta+x*.05);
    const center=[37,30,31,34,32][code];
    const forms=[
      [[.35,.35],[-.04,1.13],[.44,.95],[.94,1.09],[1.02,1],[1,.35]],
      [[.11,.26],[-.41,1.04],[.45,1.02],[1.36,1.02],[.89,.42],[1,.23]],
      [[.25,.25],[-.08,.61],[.51,1.06],[1.08,.63],[.78,.53],[1,.25]],
      [[.37,.52],[-.4,1.09],[.56,.96],[.82,1.08],[1.2,.96],[1,.38]],
      [[.19,.47],[-.1,.71],[.61,1.08],[.83,.83],[1.04,.61],[1,.38]]
    ][code];
    function corolla(scale,off,c){
      const offset=rand(0,tau);
      let d='';
      const base=forms[5][1];
      for(let j=0;j<n;j++){
        const angle=off+arc*j,ht=scale*(.99+.065*sin(offset+2.42*j));
        const point=([u,v],k)=>ray(angle+arc*u+twist*v*v,v*(k===5?scale:ht));
        if(!j)d='M'+ray(off,base*scale);
        d+='C'+forms.map(point).join(' ');
      }
      path(d+'Z',c);
    }
    if(!small&&(code===2||code===4))corolla(96,arc*.52,b);
    corolla(100,0,a);
    if(code===0||code===3) corolla(63,arc*.45,b);
    else if(code===1&&!small)corolla(66,arc*.46,b);
    let veins='',pips='';
    const count=small?n:n*2;
    for(let k=0;k<count;k++){
      const angle=arc*.5+tau*k/count;
      const len=(code===2||code===4)?(k%2?44:77):(k%2?44:54);
      veins+='M'+ray(angle,22)+'L'+ray(angle+twist*.4,len);
      if(!small&&detail>=4&&k%2===0)pips+='M'+ray(angle+twist*.54,len+8)+'l.1 .1';
    }
    line(veins,ink,small?3.5:2);
    if(pips)line(pips,paper,4.7);
    dot(0,0,center,ink);
    const disc=code===2||code===3?paper:b;
    dot(-2,-1,center*.69,disc);
    if(small){dot(-2,-1,center*.29,ink);end();return}
    let seeds='';
    const spots=10+detail*3;
    for(let i=0;i<spots;i++)seeds+='M'+ray(i*2.39996,center*.52*Math.sqrt(i/spots))+'l.1 .1';
    line(seeds,ink,4.2);
    if(detail>3){
      let rim='';
      for(let i=0;i<n*2;i++)rim+='M'+ray(i*arc/2,center*.84)+'l.1 .1';
      line(rim,paper,2.4);
    }
    end();
  }
  for(const f of plants.slice().sort((a,b)=>a.r-b.r))flower(f);
  end();return out;
};
