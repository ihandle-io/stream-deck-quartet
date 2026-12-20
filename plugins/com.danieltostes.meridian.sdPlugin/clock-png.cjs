'use strict';
const {deflateSync,crc32}=require('node:zlib');
const T=120,W=9*T;
function chunk(type,buf){
  const b=Buffer.alloc(buf.length+12);
  b.writeUInt32BE(buf.length);b.write(type,4);buf.copy(b,8);
  b.writeUInt32BE(crc32(b.subarray(4,b.length-4)),b.length-4);
  return b;
}
const head=Buffer.alloc(13);head.writeUInt32BE(T);head.writeUInt32BE(T,4);head[8]=8;head[9]=2;
const start=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head)]);
const end=chunk('IEND',Buffer.alloc(0));
function tile(source,col,row) {
  const b=Buffer.allocUnsafe(T*(1+T*3));
  let j=0;
  for(let y=0;y<T;y++){
    const i=((y+row*T)*W+col*T)*3;
    b[j++]=1;
    b[j++]=source[i];b[j++]=source[i+1];b[j++]=source[i+2];
    for(let k=i+3;k<i+T*3;k++) b[j++]=source[k]-source[k-3];
  }
  return Buffer.concat([start,chunk('IDAT',deflateSync(b,{level:1})),end]).toString('base64');
}

module.exports={tile,T,W};
