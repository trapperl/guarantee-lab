"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const test=require("node:test"),assert=require("node:assert/strict");
const {brief,digest}=require("./brief");
const {openSession}=require("./mcp");

function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v15-mcp-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"packet.json");
  const packet={subject:"theme",revision:"r2",
    questions:[{id:"color",question:"Which color is the default?",format:["red","blue"]}],
    sources:[
      {id:"doc.1",kind:"docs",origin:"peer.txt",text:"The default is red."},
      {id:"test_2",kind:"test",origin:"app.test.js",text:"assert.equal(theme(), 'red')"}
    ]};
  fs.writeFileSync(file,JSON.stringify(packet));
  fs.writeFileSync(path.join(dir,"peer.txt"),"private peer report");
  return {dir,file,packet,pin:digest(packet)};
}

test("each session returns isolated copies of its fixed prompt, index and startup excerpts",t=>{
  const {file,packet,pin}=fixture(t);
  const sessions=["rules","usage"].map(role=>openSession([role,file,pin]));
  fs.unlinkSync(file);
  for(const [i,role] of ["rules","usage"].entries()){
    const {call}=sessions[i];
    const {packetId,prompt,promptSha256}=brief(packet,role);
    const {subject,revision,questions,sources}=packet;
    const expected={role,packetId,prompt,promptSha256,subject,revision,questions,
      sources:sources.map(({id,kind,origin})=>({id,kind,origin}))};
    const index=call("requirement_brief",{});
    assert.deepEqual(index,expected);
    index.questions[0].format.pop();
    index.sources[0].id="changed";
    assert.deepEqual(call("requirement_brief",{}),expected);
    for(const source of sources){
      const read=()=>call("evidence_excerpt",{id:source.id});
      read().text="changed";
      assert.deepEqual(read(),source);
    }
  }
});

test("startup and calls reject role changes, unexpected fields and non-source IDs",t=>{
  const {file,packet,pin}=fixture(t);
  const {call}=openSession(["usage",file,pin]);
  for(const input of [null,[],{role:"rules"},{file},JSON.parse('{"__proto__":{}}')]){
    assert.throws(()=>call("requirement_brief",input));
    assert.throws(()=>call("evidence_excerpt",input));
  }
  for(const input of [{},{id:"doc.1",file},{id:["doc.1"]},{id:"color"},{id:"constructor"},{id:"../peer.txt"}])
    assert.throws(()=>call("evidence_excerpt",input));
  assert.throws(()=>call("peer_report",{}));
  assert.throws(()=>openSession(["rules",file]),/Expected/);
  assert.throws(()=>openSession(["other",file,pin]),/role/);
  fs.symlinkSync(file,file+".link");
  assert.throws(()=>openSession(["rules",file+".link",pin]),/Cannot read/);
  const bad={...packet,reviews:["private host data"]};
  fs.writeFileSync(file,JSON.stringify(bad));
  assert.throws(()=>openSession(["rules",file,digest(bad)]),/Expected exactly/);
});

test("stdio offers two read-only tools and withholds unrequested text and stale snapshots",t=>{
  const {dir,file,packet,pin}=fixture(t);
  const input=[
    {id:1,method:"initialize",params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"},
    {id:3,method:"tools/call",params:{name:"requirement_brief"}},
    {id:4,method:"tools/call",params:{name:"evidence_excerpt",arguments:{id:"doc.1"}}},
    {id:5,method:"tools/call",params:{name:"evidence_excerpt",arguments:{id:"peer.txt"}}},
    {id:6,method:"tools/call",params:{name:"inject",arguments:{file}}}
  ].map(msg=>JSON.stringify({jsonrpc:"2.0",...msg})+"\n").join("");
  const run=()=>spawnSync(process.execPath,[require.resolve("./mcp"),"usage",file,pin],{cwd:dir,input,encoding:"utf8"});
  const result=run();
  assert.equal(result.status,0,result.stderr);
  const replies=result.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(replies.map(r=>r.id),[1,2,3,4,5,6]);
  assert.equal(replies[0].result.serverInfo.version,"0.15.0");
  const tools=replies[1].result.tools;
  assert.deepEqual(tools.map(t=>t.name),["requirement_brief","evidence_excerpt"]);
  for(const tool of tools){
    assert.deepEqual(tool.annotations,{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false});
    assert.equal(tool.inputSchema.additionalProperties,false);
  }
  assert.deepEqual(tools[1].inputSchema.properties.id.enum,packet.sources.map(s=>s.id));
  assert.equal(replies[2].result.structuredContent.prompt,brief(packet,"usage").prompt);
  assert.deepEqual(replies[3].result.structuredContent,packet.sources[0]);
  assert.equal(replies[4].result.isError,true);
  assert.equal(replies[5].error.code,-32602);
  assert.doesNotMatch(result.stdout,/private peer report|assert\.equal/);
  assert.equal(fs.readFileSync(file,"utf8"),JSON.stringify(packet));
  packet.sources[0].text="New snapshot";
  fs.writeFileSync(file,JSON.stringify(packet));
  const stale=run();
  assert.equal(stale.status,2);
  assert.equal(stale.stdout,"");
  assert.match(stale.stderr,/pin mismatch/);
  fs.writeFileSync(file,"private host data");
  const malformed=run();
  assert.equal(malformed.status,2);
  assert.equal(malformed.stdout,"");
  assert.equal(malformed.stderr.trim(),"Cannot read source packet");
});
