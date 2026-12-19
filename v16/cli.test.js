"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const test=require("node:test"),assert=require("node:assert/strict");
const {brief,digest}=require("../v15/brief");
const {run}=require("./cli");
const {openSession}=require("./mcp");

function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v16-cli-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,value){
    const file=path.join(dir,name+".json");
    fs.writeFileSync(file,JSON.stringify(value));
    return file;
  }
  const packet={subject:"get()",revision:"r1",
    questions:[{id:"result",question:"What does get() return?",format:"decimal"}],
    sources:[
      {id:"D",kind:"docs",origin:"README",text:"The call returns 5."},
      {id:"C",kind:"caller",origin:"app.rs",text:"return get();"},
      {id:"T",kind:"test",origin:"test.rs",text:"assert_eq!(get(), 5);"}
    ]};
  const pin=digest(packet);
  const readings=packet.sources.map(s=>s.kind==="caller"?
    {source:s.id,state:"forwards",values:[],reason:"Relays the result."}:
    {source:s.id,state:"asserts",values:["5"],reason:s.text});
  const reviews=["rules","usage"].map(role=>({
    role,agent:"agent-"+role,promptSha256:brief(packet,role).promptSha256,
    findings:[{id:"result",requirement:"Return five.",limit:"Only get().",readings}]
  }));
  return {write,packet,file:write("packet",packet),pin,pair:write("pair",{packetId:pin,reviews}),reviews};
}

const command=args=>spawnSync(process.execPath,[require.resolve("./cli"),...args],{encoding:"utf8"});

test("inspect, brief and inject preserve the pinned packet and prompts",t=>{
  const {write,packet,file,pin}=fixture(t);
  assert.deepEqual(run(["inspect",file]),{packetId:pin,subject:"get()",revision:"r1",questions:1,excerpts:3});
  for(const role of ["rules","usage"])
    assert.deepEqual(run(["brief",file,pin,role]),brief(packet,role));
  const edit=write("edit",{source:"D",before:"5",after:"6"});
  const revised=run(["inject",file,pin,edit]);
  assert.equal(revised.basePacketId,pin);
  assert.equal(revised.packetId,digest(revised.packet));
  assert.equal(revised.packet.sources[0].text,"The call returns 6.");
  assert.deepEqual(JSON.parse(fs.readFileSync(file,"utf8")),packet);
  const changed=write("changed",revised.packet);
  for(const args of [["brief",changed,pin,"rules"],["inject",changed,pin,edit],["checks",changed,pin]])
    assert.throws(()=>run(args),/pin mismatch/);
});

test("checks emits the receipt directly and infer regenerates it even when both reviewers err",t=>{
  const {write,file,pin,pair,reviews}=fixture(t);
  const checked=command(["checks",file,pin]);
  assert.equal(checked.status,0,checked.stderr);
  const receipt=JSON.parse(checked.stdout);
  assert.deepEqual(Object.keys(receipt).sort(),["checks","packetId"]);
  assert.equal(receipt.packetId,pin);
  const simplify=({id,source,state,values})=>({id,source,state,values});
  assert.deepEqual(receipt.checks.map(simplify),reviews[0].findings[0].readings.map(r=>simplify({id:"result",...r})));
  const good=command(["infer",file,pin,pair]);
  assert.equal(good.status,0,good.stderr);
  const report=JSON.parse(good.stdout);
  assert.equal(report.version,"0.16.0");
  assert.equal(report.controlSha256,digest(receipt));
  assert.equal(report.results[0].predicate.equals,"5");
  for(const review of reviews)
    for(const row of review.findings[0].readings)if(row.state==="asserts")row.values=["6"];
  const bad=command(["infer",file,pin,write("bad",{packetId:pin,reviews})]);
  assert.equal(bad.status,1,bad.stderr);
  const withheld=JSON.parse(bad.stdout);
  assert.equal(withheld.controlSha256,report.controlSha256);
  assert.deepEqual(withheld.withheld,["result"]);
  assert.equal(withheld.results[0].predicate,null);
});

test("reject stale records, external checks, extra arguments and malformed JSON",t=>{
  const {write,file,pin,pair,reviews}=fixture(t);
  const stale=digest("stale"),receipt=run(["checks",file,pin]),checks=write("checks",receipt);
  const base=["infer",file,pin,pair];
  for(const args of [[],["scan","docs"],["scan","docs",file,"extra"],
    ["inspect",file,"extra"],["brief",file,pin,"rules","extra"],
    ["inject",file,pin,pair,"extra"],["checks",file],["checks",file,pin,checks],
    [...base,checks],[...base,digest(receipt)],[...base,checks,digest(receipt)]])
    assert.throws(()=>run(args),/v16\/cli\.js/);
  for(const args of [["checks",file,stale],["infer",file,stale,pair],
    ["infer",file,pin,write("old",{packetId:stale,reviews})],
    ["infer",file,pin,write("extra",{packetId:pin,reviews,checks:receipt.checks})],
    [...base,checks,digest(receipt)]]){
    const rejected=command(args);
    assert.equal(rejected.status,2);
    assert.equal(rejected.stdout,"");
  }
  fs.writeFileSync(file,"private host data");
  const invalid=command(["checks",file,pin]);
  assert.equal(invalid.status,2);
  assert.equal(invalid.stdout,"");
  assert.equal(invalid.stderr.trim(),"Invalid JSON input");
});

test("MCP keeps the two pinned v15 reviewer tools and exposes no checks or peer reports",t=>{
  const {file,pin,packet,pair}=fixture(t);
  for(const role of ["rules","usage"]){
    const args=[role,file,pin],session=openSession(args),previous=require("../v15/mcp").openSession(args);
    assert.equal(session.version,"0.16.0");
    assert.deepEqual(session.tools,previous.tools);
    assert.deepEqual(session.tools.map(t=>t.name),["requirement_brief","evidence_excerpt"]);
    assert.deepEqual(session.call("requirement_brief",{}),previous.call("requirement_brief",{}));
    for(const source of packet.sources)assert.deepEqual(session.call("evidence_excerpt",{id:source.id}),source);
    for(const name of ["checks","controls","infer","peer_report"])assert.throws(()=>session.call(name,{}),/Unavailable/);
    assert.throws(()=>openSession([...args,pair]),/Expected/);
    assert.throws(()=>openSession([role,file,digest("old")]),/pin mismatch/);
  }
  const input=JSON.stringify({jsonrpc:"2.0",id:1,method:"initialize",
    params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1"}}})+"\n";
  const server=spawnSync(process.execPath,[require.resolve("./mcp"),"rules",file,pin],{input,encoding:"utf8"});
  assert.equal(server.status,0,server.stderr);
  assert.equal(JSON.parse(server.stdout).result.serverInfo.version,"0.16.0");
});
