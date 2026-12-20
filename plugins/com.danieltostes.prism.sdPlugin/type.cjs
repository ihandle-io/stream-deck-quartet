'use strict';
const font=require('./glyphs.json');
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
const paper='#F0FFFF',ink='#051424';module.exports={paper,ink,text,box,circle,svg}
