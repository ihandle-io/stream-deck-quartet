'use strict';
const font=require('./glyphs.json');
const {cities,pitch,noteName}=require('./music.cjs');
const ink='#0C0D20',paper='#FFF9EE',pink='#FF88C4',cream='#FFCF88',teal='#62F4D6',blue='#89C7FF',violet='#BD9EFF';
const colors=[pink,cream,teal,violet];
const zone=cities.map(c=>new Intl.DateTimeFormat('en-GB',{timeZone:c.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
function text(value,y,size,fill=paper,maxWidth=91,cx=50) {
  const glyphs=Array.from(String(value),letter=>font[letter]||font['?']);
  const width=glyphs.reduce((sum,[w])=>sum+w-42,42);
  const scale=Math.min(size/2048,maxWidth/width);
  let x=0,body='';
  for(const [w,path] of glyphs) {
    if(path) body+='<path transform="translate('+x+' 0)" d="'+path+'"/>';
    x+=w-42;
  }
  return '<g fill="'+fill+'" transform="translate('+(cx-width*scale/2).toFixed(2)+' '+y+') scale('+scale+' '+(-scale)+')">'+body+'</g>';
}
function box(x,y,w,h,r,c,opacity=1) {
  return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'" opacity="'+opacity+'"/>';
}
function circle(x,y,r,c,opacity=1) {
  return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" opacity="'+opacity+'"/>';
}
function svg(g,bg=ink,w=100) {
  const pixels=w===100?144:200;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+pixels+'" height="'+(w===100?144:100)+'" viewBox="0 0 '+w+' 100">'+box(0,0,w,100,0,bg)+g+'</svg>';
}
const shapes={
  play:'M7 3L22 12L7 21Z',
  stop:'M4 4H20V20H4Z',
  studio:'M3 8V17M7.5 5V20M12 2V22M16.5 5V20M21 8V17',
  sky:'M2 14H22M4 17.5H20M8 21H16M4 11A8 8 0 0 1 20 11Z',
  echo:'M5 8H19Q21 8 22 17Q23 23 18 19L15 16H9L6 19Q1 23 2 17Q3 8 5 8ZM5.5 12H9.5M7.5 10V14M15.5 13H15.6M18 11H18.1M7 5H17',
  meridian:'M3 19V5H6L12 12L18 5H21V19H18V10L12 17L6 10V19Z',
  again:'M4 10A8.4 8.4 0 1 1 4.5 16M3 4V10H9',
  new:'M4 12H20M12 4V20',
  exit:'M10 4L2 12L10 20M2 12H21',
  map:'M3 20V12H8V20M8 20V6H13V20M13 20V10H20V20M1 20H23M10.5 2V6M17 7V10',
  record:'M12 3A9 9 0 1 0 12.01 3ZM12 9A3 3 0 1 0 12.01 9Z',
  mix:'M2 6H5C10 6 13 18 18 18H22M18 14L22 18L18 22M2 18H5Q7 18 9 15M14 9Q16 6 18 6H22M18 2L22 6L18 10',
  space:'M12 9A3 3 0 1 0 12.01 9ZM7 6Q1 12 7 18M17 6Q23 12 17 18M4 3Q-4 12 4 21M20 3Q28 12 20 21',
  stage:'M4 4H20Q22 4 22 6V16Q22 18 20 18H4Q2 18 2 16V6Q2 4 4 4ZM8 22H16M12 18V22M6 13L9 10L12 13L17 8L20 11',
  volume:'M2 9H6L12 4V20L6 15H2ZM16 8Q20.5 12 16 16M19 5Q26 12 19 19',
  mute:'M2 9H6L12 4V20L6 15H2ZM16 9L22 15M16 15L22 9',
  kick:'M12 2A10 10 0 1 0 12.01 2ZM12 7A5 5 0 1 0 12.01 7Z',
  snare:'M2 8L22 3M5 12L21 8M3 16H21M6 20H18',
  bass:'M2 12Q7 -4 12 12T22 12',
  keys:'M3 16V8M9 19V5M15 16V8M21 21V3',
  spark:'M12 0Q12 11 24 12Q12 12 12 24Q11 12 0 12Q12 11 12 0Z',
  ring:'M12 3A9 9 0 1 0 12.01 3Z',
  diamond:'M12 2L22 12L12 22L2 12Z',
  cross:'M5 5L19 19M19 5L5 19',
  triangle:'M12 3L22 20H2Z'
};
function icon(id,x,y,w,c,stroke=2) {
  const solid=['spark','play','stop','meridian'].includes(id);
  return '<path transform="translate('+x+' '+y+') scale('+w/24+')" d="'+shapes[id]+'" fill="'+(solid?c:'none')+'" stroke="'+c+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(solid?0.65:stroke)+'"/>';
}
function action(id) {
  const [name,color,mark]={
    play:['Play',teal],stop:['Stop','#FF877F'],studio:['Studio',pink],sky:['Sky',cream],echo:['Echo',violet],
    meridian:['Meridian','#8FEF9D'],again:['Replay',teal],new:['Restart',cream],exit:['Back',violet]
  }[id];
  const main=id==='play'||id==='stop';
  const fg=main?ink:color;
  return svg(icon(mark||id,28,12,44,fg)+text(name,84,20,fg,88),main?color:'#17182D');
}
function studio(slot,scene,pattern,active=false) {
  const row=slot>>3,col=slot%8,val=Number(pattern[slot]),lit=val>0;
  const accent=colors[row],bg=active?paper:lit?accent:col%4===0?'#232441':'#17182D';
  const fg=active||lit?ink:accent;
  const title=['Kick','Rim','Bass','Keys'][row];
  let g=icon(['kick','snare','bass','keys'][row],31,22,38,fg,2.4);
  if(!lit)g='<g opacity="0.35">'+g+'</g>';
  let label=col===0?title:lit&&row>1?noteName(pitch(scene,row,val)):lit&&val===2?'Accent':String(col+1);
  g+=text(label,86,19,fg);
  if(active)g+=box(9,6,82,6,3,lit?'#FF568C':ink);
  else if(lit)g+=circle(86,13,4,ink);
  return svg(g,bg);
}
function echo(slot,highlight,wrong) {
  const group=(slot%8)>>1;
  const color=colors[group],on=group===highlight;
  const fg=on?ink:color;
  const x=(slot%2)*100,y=(slot>>3)*100;
  const symbols=['ring','triangle','cross','diamond'];
  const backdrop=on?(wrong?'#FF675E':color):['#3A1836','#362319','#0D3235','#241F42'][group];
  let g=icon(symbols[group],22,122,156,fg,2.9);
  for(let col=0;col<2;col++) {
    const pos=col*100+50;
    g+=text(String(group+1).padStart(2,'0'),66,40,fg,84,pos);
    for(let i=0;i<group+1;i++)g+=box(pos-8*group+i*16-4,328,8,42,4,fg);
  }
  return svg('<g transform="translate('+(-x)+' '+(-y)+')">'+g+'</g>',backdrop);
}
function strip(title,detail,shape,color,ratio=null) {
  let g=box(3,3,194,94,12,'#191A31');
  g+=circle(35,47,24,color,0.12)+icon(shape,21,33,28,color,1.9);
  g+=text(title,40,23,paper,125,124)+text(detail,70,20,color,125,124);
  if(ratio!==null) {
    g+=box(16,85,168,4,2,'#36374E');
    if(ratio>0)g+=box(16,85,Math.max(4,168*ratio),4,2,color);
  }
  return svg(g,'#080916',200);
}
function dial(i,s,now=Date.now()) {
  const {prefs:p,mode,game,notice,recordedSeconds,stage,step,playing}=s;
  const current=p.cities[p.scene];
  if(notice[i])return strip(...notice[i]);
  if(mode==='echo'&&i<4){
    const progress=game.sequence.length;
    const message={watch:'Watch',play:'Your turn',win:'Nice!',fail:'Try again'};
    return [
      strip('Round',String(progress-2),'echo',pink),
      strip('Best',String(p.best),'spark',cream),
      strip(message[game.phase],game.phase==='play'?game.index+' / '+progress:progress+' notes','studio',teal,game.index/progress),
      strip('Replay','Press','again',violet)
    ][i];
  }
  const percent=n=>Math.round(n*100)+'%';
  switch(i) {
    case 0:return strip(cities[p.scene].name,zone[p.scene].format(now),'map',[pink,cream,blue][p.scene]);
    case 1:return recordedSeconds===null ?
      strip(current.bpm+' BPM','Record','record','#FF928B',playing?(step+1)/8:null) :
      strip('REC '+String(recordedSeconds).padStart(2,'0')+'s','Save take','stop','#FF817A',recordedSeconds/60);
    case 2:return strip('Loop '+'ABCD'[current.bank],'Remix','mix',cream);
    case 3:return strip('Space',p.dry?'Dry':percent(p.space),'space',teal,p.dry?0:p.space);
    case 4:return strip(stage?(process.platform==='win32'?'On PC':'On Mac'):'Stage',stage?'Close':(process.platform==='win32'?'Open PC':'Open Mac'),'stage',blue,p.glow);
    case 5:return strip(p.muted?'Muted':'Level',p.muted?'Unmute':percent(p.level),p.muted?'mute':'volume',p.muted?'#FF817A':violet,p.muted?0:p.level);
  }
}
module.exports={icon,text,svg,box,circle,action,studio,echo,dial,colors,ink,teal,pink,blue,cream,violet,paper};
