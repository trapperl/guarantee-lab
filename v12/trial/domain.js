"use strict";
const flags=[false,true],tags=[0,1,2,3,4,5,6,7,9,255];
const gains=[String(-(1n<<127n)),"-1","0","1",String((1n<<127n)-1n)];
const extra=[["-1","0",false,"5"],["9","10",false,"11"],["10","10",false,"11"]];
const search=[[[9,2,7,2],2],[[9,0,9],9],[[],9]];
for(let n=0;n<=4;n++) for(let i=0;i<3**n;i++) for(let k=0;k<3;k++)
  search.push([Array.from({length:n},(_,j)=>Math.floor(i/3**j)%3),k]);
function inputs(id) {
  if(id==="search") return search;
  const all=[];
  if(id==="credit"){
    for(const a of tags) for(const b of tags)
      for(const c of flags) for(const d of flags) for(const e of flags) for(const f of flags)
        all.push([a,b,c,d,e,f]);
  } else if(id==="prune"){
    for(const a of gains) for(const b of gains) for(const p of flags) for(const d of gains)
      all.push([a,b,p,d]);
    all.push(...extra);
  } else throw Error("Unknown domain");
  return all;
}
// Independent readings of the three written promises. A search with
// duplicates has a set of permitted answers, not one prescribed index.
function allowed(id,args) {
  if(id==="credit")return [args[0]===1&&args[1]===1&&args.slice(2).every(Boolean)?"1":"0"];
  if(id==="prune")return [args[2]||BigInt(args[0])>=BigInt(args[1])?"0":"1"];
  if(id!=="search") throw Error("Unknown domain");
  const hits=args[0].flatMap((x,i)=>x===args[1]?[String(i)]:[]);
  return hits.length?hits:["-"];
}
module.exports={extra,search,inputs,allowed,tags};
