'use strict';
// TIDE • silk-screened waves, with tightly spaced rulings at the silhouette.
module.exports=function tide({rnd,p,detail=5,phase=0}){
  const [paper,ink,a,b,c,d]=p, pi=Math.PI, sin=Math.sin, cos=Math.cos;
  const time=(phase%16)*pi/8,rand=(lo,hi)=>lo+(hi-lo)*rnd(),num=v=>Math.round(v);
  const tilt=rand(-42,42), flip=rnd()<.5?-1:1;
  let out='<rect width="800" height="400" fill="'+paper+'"/>';
  out+='<g transform="translate(400 200) rotate('+num(tilt)+') scale('+flip+' 1)">';
  const hue=rnd()<.5?[a,b,c,d]:[c,d,a,b];
  function ribbon(level,amp,width,step,offset,colors,weight){
    const shift=rand(-.47,.47),wobble=rand(0,6.28),pulse=rand(0,6.28),swing=rand(.3,.52);
    const rails=[],end=Math.ceil(465/step + Math.abs(offset)/step + 1.03);
    for(let i=-end;i<=end;i++){
      const side=i%2===0?1:-1;
      const theta=time+i*1.95+wobble;
      const radius=width*(.72+.28*sin(theta+.2));
      const x=step*i+offset+step*.21*cos(theta);
      const y=level+amp*side*(.91+.22*sin(time+i*2.7+pulse));
      rails.push({x,y,radius,skew:shift*radius+step*.19*sin(pulse+i*2.3+time),bend:step*(swing+.13*cos(theta)),rot:step*.14*sin(theta+pulse)});
    }
    function rail(t){
      const u=-cos(pi*t);
      return rails.map(k=>{
        const x=k.x+k.skew*u, y=k.y+u*k.radius,r=k.bend+k.rot*u;
        return [num(x-r),num(y),num(x),num(y),num(x+r),num(y)];
      });
    }
    function curve(line,back){
      let k=back?line.length-1:0,s=back?-1:1;
      let path=line[k][2]+' '+line[k][3]+'C';
      while(line[k+s]){
        let f=line[k],g=line[k+s];
        path+=f[back?0:4]+' '+f[3]+' '+g[back?4:0]+' '+g[3]+' '+g[2]+' '+g[3]+' ';
        k+=s;
      }
      return path;
    }
    const bands=weight+detail;
    let last=rail(0);
    for(let i=0;i<bands;i++){
      const next=rail((i+1)/bands);
      const color=colors[i%colors.length];
      out+='<path d="M'+curve(last,false)+'L'+curve(next,true)+'Z" fill="'+color+'" stroke="'+color+'" stroke-width=".95"/>';
      if(i%5===2 || weight===9&&i===bands-2){
        const ruling=colors[(i+1)%colors.length];
        let lines='';
        for(let j=1;j<=4;j++) lines+='M'+curve(rail((i+j*.176)/bands),false);
        out+='<path d="'+lines+'" fill="none" stroke="'+ruling+'" stroke-width="1.25"/>';
      } else if (i%5===4 && weight>6){
        const echo=colors[(i+1)%colors.length];
        out+='<path d="M'+curve(rail((i+.78)/bands),false)+'" fill="none" stroke="'+echo+'" stroke-width="1.4"/>';
      }
      last=next;
    }
  }
  const span=rand(226,370);
  const offset=rand(-.54,.54)*span;
  const [red,gold,blue,pink]=hue;
  const theme=rnd(), curveScale=rand(.86,1.12);
  ribbon(-214,110,110,span*.96,offset+70,[paper,ink],6);
  ribbon(176,143,130,span,-offset-30,[ink,blue,ink,blue,ink,paper,ink,paper],7);
  ribbon(-80,145,133,span,offset-100,[red,ink,red,ink,red,pink,red,pink],6);
  ribbon(20,rand(81,145),139*curveScale,span,offset,theme<.4?[ink,paper,ink,paper,ink,gold,ink,paper]:theme<.72?[ink,paper,ink,paper,ink,red,ink,gold,ink,blue]:[ink,blue,ink,paper,ink,paper,ink,paper,ink,pink],9);
  return out+'</g>';
};
