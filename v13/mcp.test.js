"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {spawnSync}=require("node:child_process");
const {openSession}=require("./mcp");
const {digest,propose}=require("./propose");
const {brief}=require("./brief");

function fixture(t) {
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v13-mcp-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"evidence.json");
  const data={
    subject:{name:"choose",params:["a","b"],kind:"choice",sourceSha256:digest("synthetic"),
      requirement:"Either input is acceptable.",intent:"any"},
    rows:[{args:[114,217],original:114}],
    variants:[{id:"privateChoice",outputs:[217]},{id:"invalidChoice",outputs:[233]}]
  };
  fs.writeFileSync(file,JSON.stringify(data));
  return {dir,file,data,pin:digest(data)};
}

test("each role receives only its own fixed brief, without alternative examples",t=>{
  const {file,data,pin}=fixture(t);
  const plan=propose(data,pin);
  const sessions=["rules","usage"].map(role=>[role,openSession([role,file,pin])]);
  fs.unlinkSync(file);
  for(const [role,{call}] of sessions) {
    const result=call("review_brief",{});
    assert.deepEqual(result,brief(plan,role));
    assert.deepEqual(result.proposals.map(p=>Object.keys(p).sort()),[["description","ensures","key"]]);
    assert.equal(result.proposals[0].key,"min");
    assert.doesNotMatch(JSON.stringify(result),/privateChoice|invalidChoice|excludes|discarded|variants|\b217\b/);
    result.role="changed";
    result.proposals[0].key="changed";
    assert.deepEqual(call("review_brief",{}),brief(plan,role));
  }
  assert.notEqual(sessions[0][1].call("review_brief",{}).prompt,sessions[1][1].call("review_brief",{}).prompt);
});

test("the client cannot change the role, plan, or evidence or invoke other tools",t=>{
  const {file,pin}=fixture(t);
  const {call}=openSession(["rules",file,pin]);
  for(const input of [null,[],false,"",{role:"usage"},{file},{pin},{planId:"other"},{key:"min"},
    JSON.parse('{"__proto__":{}}')]) assert.throws(()=>call("review_brief",input));
  for(const method of ["read_source","evidence","propose","execute","write","release","constructor"])
    assert.throws(()=>call(method,{}));
});

test("startup requires a known role, pinned evidence and a reviewable plan",t=>{
  const {file,pin,data}=fixture(t);
  assert.throws(()=>openSession(["rules",file]),/Expected/);
  assert.throws(()=>openSession(["rules",file,pin,"extra"]),/Expected/);
  assert.throws(()=>openSession(["other",file,pin]),/role/);
  assert.throws(()=>openSession(["usage",file,digest("different")]),/pin mismatch/);
  data.variants=[];
  fs.writeFileSync(file,JSON.stringify(data));
  assert.throws(()=>openSession(["rules",file,digest(data)]),/No proposals/);
  data.rows[0].original=0;
  fs.writeFileSync(file,JSON.stringify(data));
  assert.throws(()=>openSession(["rules",file,digest(data)]),/baseline conflict/);
});

test("stdio advertises one read-only tool and discloses only the selected brief",t=>{
  const {file,dir,data,pin}=fixture(t);
  const input=[
    {id:1,method:"initialize",params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"},
    {id:3,method:"tools/call",params:{name:"review_brief"}},
    {id:4,method:"tools/call",params:{name:"review_brief",arguments:{role:"rules"}}},
    {id:5,method:"tools/call",params:{name:"write",arguments:{path:file}}}
  ].map(msg=>JSON.stringify({jsonrpc:"2.0",...msg})+"\n").join("");
  const run=()=>spawnSync(process.execPath,[require.resolve("./mcp"),"usage",file,pin],{cwd:dir,input,encoding:"utf8"});
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,"");
  const replies=result.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(replies.map(r=>r.id),[1,2,3,4,5]);
  assert.equal(replies[0].result.serverInfo.version,"0.13.0");
  const tools=replies[1].result.tools;
  assert.deepEqual(tools.map(t=>t.name),["review_brief"]);
  assert.deepEqual(tools[0].annotations,{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false});
  assert.deepEqual(tools[0].inputSchema,{type:"object",properties:{},required:[],additionalProperties:false});
  const expected=brief(propose(data,pin),"usage");
  assert.deepEqual(replies[2].result.structuredContent,expected);
  assert.deepEqual(replies[2].result.content,[{type:"text",text:JSON.stringify(expected)}]);
  assert.equal(replies[3].result.isError,true);
  assert.equal(replies[4].error.code,-32602);
  assert.deepEqual(fs.readdirSync(dir),["evidence.json"]);
  assert.equal(fs.readFileSync(file,"utf8"),JSON.stringify(data));
  fs.writeFileSync(file,"privateChoice");
  const bad=run();
  assert.equal(bad.status,2);
  assert.equal(bad.stdout,"");
  assert.match(bad.stderr,/Cannot read evidence record/);
  assert.doesNotMatch(bad.stderr,/privateChoice/);
});
