"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const {brief,digest,validate}=require("./brief");
const {openSession}=require("./mcp");

function fixture(t) {
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v14-mcp-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"packet.json");
  const packet={
    subject:"button",revision:"r1",
    questions:[{id:"color",question:"Which color is used?",format:["red","blue"]}],
    sources:[
      {id:"doc.1",kind:"docs",origin:"private.txt",text:"The default is red."},
      {id:"call-2",kind:"caller",origin:"app.js",text:"button('blue')"},
      {id:"test_3",kind:"test",origin:"app.test.js",text:"assert.equal(button().color, 'red')"}
    ]
  };
  fs.writeFileSync(file,JSON.stringify(packet));
  fs.writeFileSync(path.join(dir,"private.txt"),"private peer findings");
  return {dir,file,packet,pin:validate(packet)};
}

function expectedIndex(packet,role) {
  const {packetId,prompt,promptSha256}=brief(packet,role);
  const {subject,revision,questions,sources}=packet;
  return {role,packetId,prompt,promptSha256,subject,revision,questions,
    sources:sources.map(({id,kind,origin})=>({id,kind,origin}))};
}

test("each role has a fixed index and reads only individual excerpts from the startup snapshot",t=>{
  const {file,packet,pin}=fixture(t);
  const sessions=["rules","usage"].map(role=>[role,openSession([role,file,pin])]);
  fs.unlinkSync(file);
  const prompts=new Set();
  for(const [role,{call}] of sessions) {
    const index=call("requirement_brief",{});
    const expected=expectedIndex(packet,role);
    assert.deepEqual(index,expected);
    prompts.add(index.prompt);
    index.questions[0].format.pop();
    index.sources[0].kind="changed";
    assert.deepEqual(call("requirement_brief",{}),expected);
    for(const source of packet.sources) {
      const input={id:source.id};
      const result=call("evidence_excerpt",input);
      assert.deepEqual(result,source);
      result.text="changed";
      assert.deepEqual(call("evidence_excerpt",input),source);
    }
  }
  assert.equal(prompts.size,2);
});

test("clients cannot switch roles, browse files, read peer reports or request arbitrary IDs",t=>{
  const {file,pin}=fixture(t);
  const {call}=openSession(["rules",file,pin]);
  for(const input of [null,[],false,"",123,{file},{role:"usage"},{pin},JSON.parse('{"__proto__":{}}')]) {
    assert.throws(()=>call("requirement_brief",input));
    assert.throws(()=>call("evidence_excerpt",input));
  }
  for(const input of [{},{id:"doc.1",role:"usage"},{id:"doc.1",file},{id:["doc.1"]},{id:null},
    {id:"color"},{id:"private.txt"},{id:"../private.txt"},{id:"constructor"},{id:"__proto__"}])
    assert.throws(()=>call("evidence_excerpt",input));
  for(const name of ["peer_report","read_source","findings","write","execute","constructor"])
    assert.throws(()=>call(name,{}));
});

test("startup rejects stale pins, malformed packets, symlinks and extra host fields",t=>{
  const {file,packet,pin}=fixture(t);
  assert.throws(()=>openSession(["rules",file]),/Expected/);
  assert.throws(()=>openSession(["rules",file,pin,"extra"]),/Expected/);
  assert.throws(()=>openSession(["other",file,pin]),/role/);
  fs.symlinkSync(file,file+".link");
  assert.throws(()=>openSession(["rules",file+".link",pin]),/Cannot read/);
  packet.sources[0].text="Replacement text.";
  fs.writeFileSync(file,JSON.stringify(packet));
  assert.throws(()=>openSession(["usage",file,pin]),/pin mismatch/);
  for(const bad of [{...packet,findings:"secret"},{...packet,sources:[...packet.sources,packet.sources[0]]},
    {...packet,sources:[{...packet.sources[0],peer:"secret"}]}]) {
    fs.writeFileSync(file,JSON.stringify(bad));
    assert.throws(()=>openSession(["rules",file,digest(bad)]),/Expected exactly|duplicate id/);
  }
});

test("stdio advertises two read-only tools and never opens a citation or leaks unrequested text",t=>{
  const {dir,file,packet,pin}=fixture(t);
  const input=[
    {id:1,method:"initialize",params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"},
    {id:3,method:"tools/call",params:{name:"requirement_brief"}},
    {id:4,method:"tools/call",params:{name:"evidence_excerpt",arguments:{id:"doc.1"}}},
    {id:5,method:"tools/call",params:{name:"evidence_excerpt",arguments:{id:"private.txt"}}},
    {id:6,method:"tools/call",params:{name:"requirement_brief",arguments:{role:"rules"}}},
    {id:7,method:"tools/call",params:{name:"write",arguments:{file}}}
  ].map(msg=>JSON.stringify({jsonrpc:"2.0",...msg})+"\n").join("");
  const run=key=>spawnSync(process.execPath,[require.resolve("./mcp"),"usage",file,key],{cwd:dir,input,encoding:"utf8"});
  const result=run(pin);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,"");
  const replies=result.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(replies.map(r=>r.id),[1,2,3,4,5,6,7]);
  assert.equal(replies[0].result.serverInfo.version,"0.14.0");
  const tools=replies[1].result.tools;
  assert.deepEqual(tools.map(t=>t.name),["requirement_brief","evidence_excerpt"]);
  for(const tool of tools)
    assert.deepEqual(tool.annotations,{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false});
  assert.deepEqual(tools[0].inputSchema,{type:"object",properties:{},required:[],additionalProperties:false});
  assert.deepEqual(tools[1].inputSchema,{type:"object",properties:{id:{type:"string",enum:packet.sources.map(s=>s.id)}},
    required:["id"],additionalProperties:false});
  for(const [i,expected] of [[2,expectedIndex(packet,"usage")],[3,packet.sources[0]]]) {
    assert.deepEqual(replies[i].result.structuredContent,expected);
    assert.deepEqual(replies[i].result.content,[{type:"text",text:JSON.stringify(expected)}]);
  }
  assert.equal(replies[4].result.isError,true);
  assert.equal(replies[5].result.isError,true);
  assert.equal(replies[6].error.code,-32602);
  assert.doesNotMatch(result.stdout,/private peer findings|button\('|assert\.equal/);
  assert.equal(fs.readFileSync(file,"utf8"),JSON.stringify(packet));
  const stale=run(digest("different"));
  assert.equal(stale.status,2);
  assert.equal(stale.stdout,"");
  assert.match(stale.stderr,/pin mismatch/);
  fs.writeFileSync(file,"private host findings");
  const bad=run(pin);
  assert.equal(bad.status,2);
  assert.equal(bad.stdout,"");
  assert.equal(bad.stderr.trim(),"Cannot read source packet");
});
