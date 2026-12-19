"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const path=require("node:path"),{spawnSync}=require("node:child_process");
const {generate,materialize,hash}=require("./generate");
const {challenge,brief}=require("./challenge");
const {read}=require("../v11/cli"),{run}=require("./cli");
const sample=path.join(__dirname,"examples/cutoff.rt"),source=read(sample);
const pairPath=path.join(__dirname,"examples/pair.json"),pair=require(pairPath);
const call=(...args)=>spawnSync(process.execPath,[path.join(__dirname,"cli.js"),...args],{encoding:"utf8"});

test("mutations are repeatable single body edits with source and result identity",()=>{
  const plan=generate(source,"late");
  assert.deepEqual(plan,generate(source,"late"));
  assert.equal(plan.sourceSha256,hash(source));
  assert.equal(plan.mutants.length,3);
  assert.equal(plan.releaseAuthorized,false);
  assert.equal(new Set(plan.mutants.map(m=>m.sha256)).size,3);
  for(const m of plan.mutants){
    assert.equal(m.line,5);
    assert.equal(m.before,source.slice(m.start,m.end));
    const next=materialize(source,plan,m.id);
    assert.equal(next,source.slice(0,m.start)+m.after+source.slice(m.end));
    assert.equal(hash(next),m.sha256);
    assert.equal(generate(next,"late").headerSha256,plan.headerSha256);
  }
  const m=plan.mutants[0],want=materialize(source,plan,m.id);
  m.after="untrusted patch";
  assert.equal(materialize(source,plan,m.id),want);
  assert.throws(()=>materialize(source+"\n",plan,m.id),/stale/);
  assert.throws(()=>materialize(source,plan,"missing"),/Unknown/);
});
test("no edits to ghost promises, sibling functions, macro arguments, strings or comments",()=>{
  const text=String.raw`// 🙂 true
fn other() -> bool { false }
fn a(x:u8,y:u8) -> bool
  ensures old { (result ≡ true) ↔ (x < y) }
{
  note!(true && x == y);
  let t = r#"x != y && true"#;
  /* nested /* !false */ x == y */
  x != y
}
fn third() -> bool { true }`;
  const plan=generate(text,"a");
  assert.equal(plan.mutants.length,3);
  assert.ok(plan.mutants.every(m=>m.line===9&&m.start>=text.lastIndexOf("x != y")));
});
test("adjacent-match changes the return only, leaves loop progress and annotated returns alone",()=>{
  const find="fn hit(xs:&[u32],k:u32)->Option<usize> { let mut j=0; while j<xs.len(){ if xs[j]==k { return Some(j); } j+=1; } None }";
  const plan=generate(find,"hit");
  assert.deepEqual(plan.mutants.map(m=>m.operator),["adjacent-match","equality"]);
  assert.match(plan.mutants[0].after,/j \+ 1 < xs\.len\(\) && xs\[j \+ 1\] == k/);
  assert.deepEqual(generate(find.replace("return ","return /*why*/ "),"hit").mutants.map(m=>m.operator),["equality"]);
});
test("nontrivial edits, boolean constants, option checks and balanced operator budget",()=>{
  const src="fn cut(bound:i128,best:i128,witness:i128,b:bool)->bool { !b && bound < best }";
  const plan=generate(src,"cut");
  assert.ok(plan.mutants.some(m=>m.after==="bound.max(witness)"));
  assert.ok(!plan.mutants.some(m=>m.before==="b"&&m.after==="witness"));
  const short=generate(src,"cut",{limit:5});
  assert.ok(short.truncated);
  assert.equal(new Set(short.mutants.map(m=>m.operator)).size,5);
  assert.deepEqual(short.mutants,plan.mutants.slice(0,5));
  const options=generate("fn f(a:Option<u8>)->bool { if a.is_none() { true } else { false } }","f");
  assert.deepEqual(options.mutants.map(m=>m.after),["is_some","false","true"]);
});
test("refuse uncertain functions, instructions disguised as options, excessive work and out-of-scope inputs",()=>{
  for(const s of [source+source,"fn late();",source+"/*",source.replace("now > due","unsafe {true}"),
    "fn late(){ fn b(){} }","fn late() { ghost { true } }","x".repeat(524289),source+"\0"])
    assert.throws(()=>generate(s,"late"));
  for(const opt of [{limit:0},{limit:129},{skip:true},{confirmed:true},{limit:1.5}])
    assert.throws(()=>generate(source,"late",opt));
  assert.throws(()=>generate("fn f("+Array.from({length:65},(_,i)=>"p"+i+":u8").join(",")+") {true}","f"),/budget/);
  assert.throws(()=>generate("fn f() {"+"true;".repeat(8200)+"}","f"),/budget/);
  assert.throws(()=>generate(source,"other"));
});
test("agreeing, dissenting, unknown or identical predictions cannot suppress mutations",()=>{
  assert.notEqual(brief("rules").sha256,brief("usage").sha256);
  const base=generate(source,"late");
  for(const a of ["yes","no","unknown"])for(const b of ["yes","no","unknown"]){
    const [x,y]=structuredClone(pair.reviews);
    const reviewed=challenge(source,"late",{...pair,reviews:[{...x,consistent:a},{...y,probe:x.probe,consistent:b}]});
    assert.equal(reviewed.agreement,a===b);
    assert.deepEqual(reviewed.plan,base);
    assert.equal(reviewed.releaseAuthorized,false);
  }
});
test("reject stale pairs, repeated identities, extra commands and missing review data",()=>{
  for(const alter of [
    p=>p.reviews.pop(),p=>p.reviews.push(p.reviews[0]),p=>p.reviews[1].role="rules",
    p=>p.reviews[1].agent=p.reviews[0].agent.toUpperCase(),p=>p.reviews[0].consistent="approved",
    p=>p.reviews[0].probe=" ",p=>p.reviews[0].skip=true,p=>p.releaseAuthorized=true,
    p=>p.name="new",p=>p.sourceSha256=hash("other"),p=>p.limit=1
  ]){
    const r=structuredClone(pair);
    alter(r);
    assert.throws(()=>challenge(source,"late",r));
  }
});
test("empty plans and truncated plans signal missing coverage",()=>{
  for(const [s,status] of [["fn late(x:u8)->u8{x}","no-supported-sites"],
    ["fn late()->bool {"+"true && ".repeat(33)+"false}","partial-plan"]]){
    const r=challenge(s,"late",{...pair,sourceSha256:hash(s)});
    assert.equal(r.status,status);
    assert.equal(r.releaseAuthorized,false);
  }
});
test("CLI emits only the requested replacement and requires a separate receipt pin",()=>{
  const {plan}=run(["challenge",sample,"late",pairPath]);
  const emitted=call("emit",sample,"late",plan.mutants[1].id);
  assert.equal(emitted.status,0);
  assert.equal(emitted.stdout,source.replace("now > due","now >= due"));
  assert.equal(call("generate",sample,"late","--limit","1").status,1);
  const assess=["assess",sample,"late",pairPath,path.join(__dirname,"examples/receipt.json")];
  const result=call(...assess,"9c26f5f9901affa1459135df12298bc4c835c71af34af90181e6fd7308b5332e");
  assert.equal(result.status,1);
  assert.ok(JSON.parse(result.stdout).results.every(r=>r.outcome==="policy-violation"));
  assert.equal(call(...assess,hash("other")).status,2);
  assert.equal(call("challenge",sample,"late").status,2);
});
