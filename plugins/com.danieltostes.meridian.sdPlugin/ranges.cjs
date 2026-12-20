'use strict';
// A dial detent selects the visible span. Its sampling interval is separate.
// Use an extra day before trimming the week so 24/7 instruments get all 168 h.
const ranges=[
 {id:'15m',label:'15 min',minutes:15},
 {id:'1h',label:'1 hour',minutes:60},
 {id:'4h',label:'4 hours',minutes:240},
 {id:'1d',label:'1 day',period:'1d',step:'1m'},
 {id:'1w',label:'1 week',period:'8d',step:'15m'},
 {id:'1mo',label:'1 month',period:'1mo',step:'1h'},
 {id:'3mo',label:'3 months',period:'3mo',step:'1d'},
 {id:'6mo',label:'6 months',period:'6mo',step:'1d'},
 {id:'1y',label:'1 year',period:'1y',step:'1d'},
 {id:'5y',label:'5 years',period:'5y',step:'1wk'}
].map((r,index)=>({...r,index}));
const day=ranges.find(r=>r.id==='1d');
function span(id){return ranges.find(r=>r.id===id)||day}
function step(id,n){return ranges[Math.max(0,Math.min(ranges.length-1,span(id).index+n))].id}
const berlin=options=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',...options});
const time=berlin({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=berlin({day:'2-digit',month:'short'});
const longDate=berlin({day:'2-digit',month:'short',year:'2-digit'});
const month=berlin({month:'short',year:'2-digit'});
function isBar(id){return ['1d','1wk'].includes(span(id).step)}
function axis(id,t){
 if(id==='1w')return date.format(t)+' '+time.format(t).slice(0,2)+'h';
 if(id==='5y'||id==='1y')return month.format(t);
 if(id==='1mo'||isBar(id))return date.format(t);
 return time.format(t);
}
function when(id,t){
 if(isBar(id))return longDate.format(t);
 if(id==='1mo'||id==='1w')return date.format(t)+' '+time.format(t);
 return time.format(t);
}
module.exports={ranges,span,step,axis,when,isBar};
