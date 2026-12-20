'use strict';
// Visual ranges for the dashboard, strip and graphs. These are display choices,
// not thermal limits, memory pressure measurements or macOS alert thresholds.
const hot='#FF5865',orange='#FF904E',amber='#FFD15C';
const load=base=>[[0,base],[50,base],[65,'#D6ED87'],[75,amber],[83,orange],[90,hot]];
const heat=[[0,'#60E6D0'],[48,'#60E6D0'],[60,'#ADE97B'],[73,amber],[82,orange],[90,hot]];
const palettes={
 cpu:load('#62DBFF'),gpu:load('#C49CFF'),
 ram:[[0,'#A2EB7C'],[68,'#A2EB7C'],[80,amber],[86,orange],[90,hot]],
 cputemp:heat,gputemp:heat,
 battery:[[0,hot],[15,hot],[25,orange],[40,amber],[65,'#74E9A3']],
 fps:[[0,hot],[24,hot],[30,orange],[45,amber],[60,'#73EEA6'],[120,'#68DDFD']],
 down:[[0,'#81BAEC'],[1,'#73D9F0'],[25,'#4DE9C0'],[200,'#B3F591']],
 up:[[0,'#9EB4F6'],[1,'#B5A2FF'],[25,'#D5A1FF'],[200,'#FFB4E6']]
};
const mix=(a,b,f)=>'#'+[1,3,5].map(i=>{
 const x=parseInt(a.slice(i,i+2),16),y=parseInt(b.slice(i,i+2),16);
 return Math.round(x+(y-x)*f).toString(16).padStart(2,'0');
}).join('').toUpperCase();
function tint(id,n){
 const stops=palettes[id];
 if(!Number.isFinite(n)||!stops)return '#9AAEC5';
 if(n<=stops[0][0])return stops[0][1];
 for(let i=1;i<stops.length;i++){
  const [a,c]=stops[i-1],[b,d]=stops[i];
  if(n<=b)return c===d?c:mix(c,d,(n-a)/(b-a));
 }
 return stops.at(-1)[1];
}
function backdrop(id,n){
 const c=tint(id,n);
 return mix('#070C15',c,c===hot?.24:c.slice(0,3)==='#FF'?.14:.062);
}
// Gradients are anchored to the numeric vertical axis of the entire screen.
// A peak keeps its own colour when the rest of the line drops, even across tiles.
function paint(id,lo,hi,bottom,top){
 const stops=[[lo,tint(id,lo)],...palettes[id].filter(([v])=>v>lo&&v<hi),[hi,tint(id,hi)]];
 const start=stops[0][1];
 if(hi<=lo||stops.every(([,c])=>c===start))return {defs:'',color:start};
 const name='scale'+id;
 const defs='<defs><linearGradient id="'+name+'" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="'+bottom+'" y2="'+top+'">'+
  stops.map(([v,c])=>'<stop offset="'+((v-lo)/(hi-lo)).toFixed(6)+'" stop-color="'+c+'"/>').join('')+
  '</linearGradient></defs>';
 return {defs,color:'url(#'+name+')'};
}
module.exports={tint,backdrop,paint};
