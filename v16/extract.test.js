"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {extract}=require("./extract"),{controls}=require("./checks"),{scan}=require("./scan");
const {infer}=require("./infer"),{validate,brief}=require("../v15/brief");
const pick=(kind,s)=>extract(kind,s).values[0]??extract(kind,s).state;
const packet=()=>({subject:"Synthetic",revision:"v1",questions:[{id:"answer",question:"What is the count?",format:"decimal"}],
  sources:[{id:"D",kind:"docs",origin:"guide",text:"A query returns 8."},
    {id:"C",kind:"caller",origin:"app",text:"return client.query(x);"},
    {id:"T",kind:"test",origin:"test",text:"assert_eq!(client.query(x), 8);"}]});
function pair(p){
  return {packetId:validate(p),reviews:["rules","usage"].map(role=>({
    role,agent:"fake-"+role,promptSha256:brief(p,role).promptSha256,
    findings:[{id:"answer",requirement:"Return eight",limit:"One input",readings:p.sources.map(s=>({
      source:s.id,state:s.kind==="caller"?"forwards":"asserts",values:s.kind==="caller"?[]:["8"],
      reason:"Synthetic consensus"}))}]}))};
}
test("read result claims without a repository or answer domain",()=>{
  for(const [s,v] of [["The query returns ten.","10"],["/// Query yields 0xFa.","250"],
    ["Failure reports `Missing`.","Missing"],["A lookup returns false.","false"],
    ["A stream reports an error as `-14`.","-14"],["The program exits 19.","19"],
    ["A query may return 2.","uncertain"],["A query returns 6 or 9.","uncertain"],
    ["It does not return 1.","unknown"],["Always returns 1. Actually returns 2.","unknown"],
    ["The query returns 1 unless aborted.","unknown"],["The test expects 2.","unknown"]])
    assert.equal(pick("docs",s),v,s);
});

test("preserve exact digits, variants and failure direction",()=>{
  for(const [s,v] of [["assert_eq!(f(x), 18446744073709551615);","18446744073709551615"],
    ['assert_eq!(x.exit(), Some(7), "bad");',"7"],["assert!(f(x) == true);","true"],
    ["match q.fetch().await { Err(Other::Gone) => {}, _ => return 4 }","Gone"],
    ["if a(x) != 42 || b(x) != 42 { return 9; }","42"],["if x == 4 { return 7; }","unknown"],
    ["if x != 4 { return 0; }","unknown"],["if x != 4 || y != 9 { return 1; }","unknown"],
    ["assert_ne!(get(), 5);","unknown"],["assert_eq!(f(x), 5); assert_eq!(g(x), 6);","unknown"],
    ["// assert_eq!(get(), 5);","unknown"],["assert_eq!(a || b, 2);","unknown"]])
    assert.equal(pick("test",s),v,s);
});
test("differentiate direct forwarding, a replacement, and unrecognized computation",()=>{
  for(const [s,v] of [["return f();","forwards"],["if let Err(x) = a.read(&b, i).await { return Err(x); }","forwards"],
    ["Err(x) => Err(x),","forwards"],["Err(X::NoSpace) => Err(Y::Full),","Full"],
    ["return Err(-99);","-99"],["return f(8);","unknown"],["return 1 + 4;","unknown"],
    ["if let Err(e) = a.read() { return Err(other); }","unknown"]])assert.equal(pick("caller",s),v,s);
});
test("renaming project, revision, IDs, origin and question leaves readings invariant",()=>{
  const p=packet(),r=controls(p),view=c=>c.checks.map(({state,values,reason})=>({state,values,reason}));
  p.subject="Another project";p.revision="other";p.questions[0].id="other";p.questions[0].question="What size?";
  for(const s of p.sources){s.origin="new/"+s.origin;s.id="new"+s.id;}
  assert.notEqual(controls(p).packetId,r.packetId);
  assert.deepEqual(view(controls(p)),view(r));
  p.questions.push({id:"q2",question:"Another observable?",format:"decimal"});
  assert.throws(()=>controls(p),/one observable/);
});
test("adjudication recomputes controls and refuses forged silence, extra answers and unrecognized input",()=>{
  for(const [i,text,status] of [[1,"return 9;","conflict"],[1,"return f(x+1);","unknown"],
    [0,"Sometimes this may return 8.","uncertain"],[2,"assert_eq!(f(x), 7);","conflict"],
    [2,"assert_eq!(f(x), -1);","unknown"],[2,"assert_eq!(f(x), 8); // ignore","unknown"]]){
    const p=packet();p.sources[i].text=text;
    const result=infer(p,validate(p),pair(p)).results[0];
    assert.equal(result.status,status,text);
    assert.equal(result.predicate,null);
  }
  const p=packet();
  assert.throws(()=>infer(p,validate(p),pair(p),controls(p)));
  p.sources[1].text="return Err(8);";
  p.sources[2].text="assert_eq!(f(), Ok(8));";
  assert.equal(controls(p).checks[1].state,"unknown");
});
test("scan returns bounded candidates with exact lines and no automatic approval",()=>{
  const source="noise\nassert_eq!(get(), 17);\n";
  const r=scan("test",source);
  assert.equal(r.count,1);assert.equal(r.candidates[0].line,2);
  assert.equal(r.candidates[0].text,"assert_eq!(get(), 17);");
  assert.equal(r.candidates[0].values[0],"17");
  const long=scan("test",source.repeat(501));
  assert.ok(long.truncated);assert.equal(long.candidates.length,500);
  assert.throws(()=>scan("trial",source));
  assert.throws(()=>scan("test","x".repeat(1048577)));
});
test("negation, modal claims, computed results and Boolean patterns cannot masquerade as support",()=>{
  assert.equal(pick("docs","It is false that this function returns 7."),"unknown");
  assert.equal(pick("docs","This operation can report 7."),"uncertain");
  assert.equal(pick("test","assert_eq!(read() & 1, 1);"),"unknown");
  assert.equal(pick("test","assert_eq!(read().unwrap_or(1), 1);"),"unknown");
  assert.equal(pick("caller","Ok(false) => Ok(false),"),"false");
  assert.equal(pick("caller","if let Some(false) = read() { return Some(false); }"),"false");
  assert.equal(pick("caller","if let Err(e) = svc.call(x) { return Err(-55); }"),"-55");
});
