'use strict';
// A patchwork of geometric, rotary screenprints, each with a small vocabulary of forms.
module.exports=function forma({rnd,p,detail,phase,edge=0}){
 const pick=n=>Math.floor(rnd()*n);
 const col=(i)=>p[((i%6)+6)%6];
 const circle=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 const box=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
 const path=(d,c)=>'<path d="'+d+'" fill="'+c+'"/>';
 let defs='',art=box(0,0,800,400,p[0]);
 const rows=2+Math.floor((detail-1)/2),unit=400/rows,cols=rows*2;
 const grid=new Set(),angle=phase*22.5;
 const chance=.14+rnd()*.23;
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const ix=j*cols+i;
   if(grid.has(ix))continue;
   const big=i+1<cols&&j+1<rows&&!grid.has(ix+1)&&rnd()<chance;
   if(big){grid.add(ix+1);grid.add(ix+cols);grid.add(ix+cols+1)}
   const sz=big?2:1,rot=90*pick(4),id='sq'+ix;
   const k=pick(6),a=col(k),b=col(k+1+pick(5)),c=([p[1],p[0],p[2],p[3]].find(q=>q!==a&&q!==b));
   const shape=pick(10);
   let body='';
   if(shape===0||shape===1){
     let n=2+Math.floor(detail*.62);
     for(let q=0;q<n;q++)body+=circle(0,0,(100-q*100/n).toFixed(2),[b,c,a][q%3]);
     body+=circle(80,80,10,c);
   }else if(shape===2){
     body+=path('M0 0H100L0 100Z',b)+circle(50,50,31,c)+circle(50,50,15,a);
   }else if(shape===3){
     body+=circle(50,50,50,b)+circle(80,48,42,a)+circle(28,48,12,c);
   }else if(shape===4||shape===5){
     body+=circle(50,50,48,b);
     for(let t=0;t<6+detail;t++)body+='<g transform="rotate('+(t*180/(6+detail)).toFixed(2)+' 50 50)">'+box(47,4,6,92,a)+'</g>';
     body+=circle(50,50,16,c)+circle(50,50,7,b);
   }else if(shape===6){
     for(let ii=0;ii<4;ii++)for(let jj=0;jj<4;jj++)body+=circle(12.5+25*ii,12.5+25*jj,11-(ii+jj)*.9,(ii+jj)%3?b:c);
   }else if(shape===7){
     body+=path('M0 100V50A50 50 0 0 1 100 50V100Z',b)+path('M25 100V50A25 25 0 0 1 75 50V100Z',a)+circle(50,77,18,c);
   }else if(shape===8){
     for(let t=-8;t<9;t++)body+='<g transform="rotate(45 50 50)">'+box(15*t,-40,7,180,b)+'</g>';
     body+=circle(50,50,24,c);
   }else body+=circle(50,50,50,b)+path('M50 0A50 50 0 0 1 50 100Z',c)+circle(50,50,18,a);
   // Skip fully clipped modules, keeping the PRNG sequence identical for all aspect ratios.
   if((i+sz)*unit<=edge||i*unit>=800-edge)continue;
   defs+='<clipPath id="'+id+'">'+box(0,0,100,100,'#000')+'</clipPath>';
   const motion=angle*((i+j)%2===0?1:-1);
   art+='<g transform="translate('+(i*unit).toFixed(2)+' '+(j*unit).toFixed(2)+') scale('+((unit*sz+.14)/100).toFixed(5)+')">'+box(0,0,100,100,a)+'<g clip-path="url(#'+id+')"><g transform="rotate('+(motion+rot)+' 50 50)">'+body+'</g></g></g>';
 }
 return '<defs>'+defs+'</defs>'+art;
};
