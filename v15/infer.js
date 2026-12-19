"use strict";
const {brief,validate,digest,shape,check,label,accepts,kinds}=require("./brief");
const instructions={
  conflict:"Resolve the incompatible requirements in the cited evidence.",
  disagreement:"Reconcile different readings of the same source. Neither reviewer breaks a tie.",
  uncertain:"Specify which of the permitted outcomes is required, or narrow the question.",
  unknown:"Clarify the source that could not be interpreted.",
  insufficient:"Supply distinct, corroborating evidence from at least two families and include all three.",
  unchecked:"Obtain an independent reading of every excerpt, including apparently silent ones.",
  supported:"Check the exact predicate against implementations and permissible alternatives."
};

function reading(packet,q,r,by) {
  shape(r,["source","state","values","reason"]);
  const src=packet.sources.find(s=>s.id===r.source);
  check(src&&label(r.reason),"Unknown source or missing reason");
  const {state,values}=r;
  check(["asserts","silent","forwards","uncertain","unknown","conflict"].includes(state),"Unknown evidence state");
  check(state!=="forwards"||src.kind==="caller","Only callers can forward");
  const count=state==="asserts"?1:state==="conflict"?2:0;
  check(Array.isArray(values)&&values.length===count&&new Set(values).size===count&&
    values.every(v=>accepts(q,v)),"Invalid evidence values for "+q.id);
  return {...r,by,kind:src.kind,origin:src.origin};
}

function index(rows,key,limit){
  check(Array.isArray(rows)&&rows.length<=limit,"Invalid row count");
  const map=new Map();
  for(const row of rows){
    check(row&&typeof row[key]==="string"&&!map.has(row[key]),"Missing or duplicate "+key);
    map.set(row[key],row);
  }
  return map;
}

function reviewers(packet,pair,pin){
  shape(pair,["packetId","reviews"]);
  check(pair.packetId===pin,"Stale reviews");
  const roles=index(pair.reviews,"role",2),agents=new Set();
  return ["rules","usage"].map(role=>{
    const review=roles.get(role);
    shape(review,["role","agent","promptSha256","findings"]);
    const {agent}=review;
    check(typeof agent==="string"&&/^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(agent)&&
      !agents.has(agent.toLowerCase()),"Distinct host identities required");
    agents.add(agent.toLowerCase());
    check(review.promptSha256===brief(packet,role).promptSha256,"Wrong reviewer prompt");
    const findings=index(review.findings,"id",packet.questions.length);
    return packet.questions.map(q=>{
      const f=findings.get(q.id);
      shape(f,["id","requirement","limit","readings"]);
      check(label(f.requirement)&&label(f.limit),"Missing requirement or limit");
      const rows=index(f.readings,"source",packet.sources.length);
      const readings=packet.sources.map(s=>reading(packet,q,rows.get(s.id),role));
      return {role,agent,requirement:f.requirement,limit:f.limit,readings};
    });
  });
}

function controls(packet,pin,receipt,controlPin){
  const perQuestion=new Map(packet.questions.map(q=>[q.id,new Map()]));
  if(receipt===undefined&&controlPin===undefined)return perQuestion;
  shape(receipt,["packetId","checks"]);
  check(receipt.packetId===pin&&digest(receipt)===controlPin,"Stale or unpinned checks");
  check(Array.isArray(receipt.checks)&&receipt.checks.length<=packet.questions.length*packet.sources.length,
    "Invalid control count");
  for(const row of receipt.checks){
    shape(row,["id","source","state","values","reason"]);
    const {id,...r}=row,q=packet.questions.find(it=>it.id===id),map=perQuestion.get(id);
    check(q&&!map.has(r.source),"Invalid or duplicate control");
    map.set(r.source,reading(packet,q,r,"control"));
  }
  return perQuestion;
}

// A single excerpt can contradict itself. Two distinct excerpts from
// the same family can contradict each other too. Neither can be outvoted.
function incompatible(rows){
  const own=rows.find(r=>r.state==="conflict");
  if(own)return [own];
  const first=rows.find(r=>r.state==="asserts");
  const other=first&&rows.find(r=>r.state==="asserts"&&r.values[0]!==first.values[0]);
  return other?[first,other]:null;
}

function decide(packet,q,reviews,checks){
  const independent=incompatible([...checks.values()]);
  const conflicts=reviews.filter(r=>incompatible(r.readings)).map(r=>r.role);
  const witness=independent||incompatible(reviews[0].readings)||incompatible(reviews[1].readings);
  const all=[...reviews.flatMap(r=>r.readings),...checks.values()];
  const flag=state=>all.some(r=>r.state===state);
  // Only these two non-assertions can be equivalent. A single concrete
  // assertion, permitted alternative or unknown reading survives this step.
  const key=r=>["silent","forwards"].includes(r.state)?"no-claim":JSON.stringify([r.state,r.values]);
  const disputed=[],unchecked=[],neutral=[],support=[];
  packet.sources.forEach((src,i)=>{
    const rows=reviews.map(r=>r.readings[i]);
    if(checks.has(src.id))rows.push(checks.get(src.id));
    else unchecked.push(src.id);
    if(new Set(rows.map(key)).size>1)disputed.push(src.id);
    else if(key(rows[0])==="no-claim")neutral.push(src.id);
    else if(rows[0].state==="asserts")support.push(src);
  });
  const missing=kinds.filter(k=>!packet.sources.some(s=>s.kind===k));
  const corroborated=support.some(a=>support.some(b=>
    a.kind!==b.kind&&a.origin!==b.origin&&a.text.trim()!==b.text.trim()));
  const answers=new Set(all.flatMap(r=>r.values));
  let status;
  if(witness)status="conflict";
  else if(answers.size>1)status="disagreement";
  else if(flag("uncertain"))status="uncertain";
  else if(flag("unknown"))status="unknown";
  else if(disputed.length)status="disagreement";
  else if(missing.length||!corroborated)status="insufficient";
  else if(unchecked.length)status="unchecked";
  else status="supported";
  const predicate=status==="supported"?{question:q.question,equals:[...answers][0]}:null;
  return {id:q.id,question:q.question,status,predicate,withheld:!predicate,action:instructions[status],
    witness,conflicts,independentConflict:!!independent,disputed,unchecked,missing,neutral,
    sourcesInAgreement:support.map(s=>s.id),reviews,controls:[...checks.values()]};
}

function infer(packet,pin,pair,receipt,controlPin){
  check(validate(packet)===pin,"Packet pin mismatch");
  const [a,b]=reviewers(packet,pair,pin),checks=controls(packet,pin,receipt,controlPin);
  const results=packet.questions.map((q,i)=>decide(packet,q,[a[i],b[i]],checks.get(q.id)));
  return {version:"0.15.0",subject:packet.subject,revision:packet.revision,packetId:pin,
    reviewsSha256:digest(pair),controlSha256:controlPin??null,
    withheld:results.filter(r=>r.withheld).map(r=>r.id),results,
    scope:"Evidence for these exact questions only. No implementation proof or release authority.",
    autoApply:false,releaseAuthorized:false};
}
module.exports={infer};
