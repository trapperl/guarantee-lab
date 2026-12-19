"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {spawnSync}=require("node:child_process");
const {openSession}=require("./mcp");
const {generate,materialize,hash}=require("./generate");

const source="fn choose(x: i32, y: i32) -> bool { x < y }\n";
function fixture(t,text=source) {
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v12-mcp-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"candidate.rt"),record=path.join(dir,"pair.json");
  fs.writeFileSync(file,text);
  return {file,record,dir};
}

test("only the original and generated pages from the startup snapshot are available",t=>{
  const text="//"+"x".repeat(17000)+"\n"+source;
  const {file}=fixture(t,text);
  const {call}=openSession([file,"choose"]);
  fs.unlinkSync(file);
  const {plan}=call("mutation_plan",{});
  assert.deepEqual(plan,generate(text,"choose"));
  assert.equal(plan.releaseAuthorized,false);
  for(const mutant of [null,...plan.mutants]) {
    const method=mutant?"read_mutant":"read_source",args=mutant?{id:mutant.id}:{};
    const first=call(method,args);
    assert.equal(first.offset,0);
    assert.equal(first.nextOffset,16000);
    const last=call(method,{...args,offset:first.nextOffset});
    assert.equal(last.nextOffset,null);
    assert.equal(last.planId,plan.planId);
    assert.equal(last.id,mutant?.id??null);
    const actual=first.sourceData+last.sourceData;
    assert.equal(actual,mutant?materialize(text,plan,mutant.id):text);
    assert.equal(hash(actual),first.sha256);
    assert.equal(last.sha256,first.sha256);
  }
});

test("host-selected reviews are checked once and cannot change the plan",t=>{
  const {file,record}=fixture(t);
  const pair={sourceSha256:hash(source),name:"choose",reviews:[
    {role:"rules",agent:"alice",consistent:"yes",probe:"choose(1,1)",expected:"false",open:"cost"},
    {role:"usage",agent:"bob",consistent:"yes",probe:"choose(0,1)",expected:"true",open:"cost"}
  ]};
  fs.writeFileSync(record,JSON.stringify(pair));
  const session=openSession([file,"choose",record]);
  pair.sourceSha256=hash("stale");
  fs.writeFileSync(record,JSON.stringify(pair));
  const report=session.call("mutation_plan",{});
  assert.equal(report.agreement,true);
  assert.equal(report.releaseAuthorized,false);
  assert.deepEqual(report.plan,generate(source,"choose"));
  assert.throws(()=>openSession([file,"choose",record]),/Stale/);
});

test("page boundaries preserve Unicode and in-process callers cannot change the plan",t=>{
  const text="//"+"x".repeat(15997)+"🌍\n"+source;
  const {file}=fixture(t,text);
  const {call}=openSession([file,"choose"]);
  const {plan}=call("mutation_plan",{});
  plan.mutants.length=0;
  assert.deepEqual(call("mutation_plan",{}).plan,generate(text,"choose"));
  const first=call("read_source",{});
  assert.equal(first.nextOffset,15999);
  assert.throws(()=>call("read_source",{offset:16000}),/offset/);
  assert.equal(first.sourceData+call("read_source",{offset:first.nextOffset}).sourceData,text);
});

test("rejects out-of-scope requests and invalid page arguments",t=>{
  const {file}=fixture(t);
  assert.throws(()=>openSession([file]),/SOURCE/);
  assert.throws(()=>openSession([file,"choose","extra","extra"]),/SOURCE/);
  const {call}=openSession([file,"choose"]);
  const {plan}=call("mutation_plan",{});
  const id=plan.mutants[0].id;
  for(const [name,args] of [
    ["read_source",{path:file}],["read_source",{id}],["mutation_plan",{limit:1}],
    ["mutation_plan",{pair:{}}],["read_mutant",{}],["read_mutant",{id:42}],
    ["read_mutant",{id:"../other"}],["read_mutant",{id,file}],["read_source",[]],
    ["execute",{id}],["write",{id}],["release",{}]
  ]) assert.throws(()=>call(name,args));
  for(const offset of [null,-1,"0",1.5,source.length+10,Number.MAX_SAFE_INTEGER+1]) {
    assert.throws(()=>call("read_source",{offset}),/offset/);
    assert.throws(()=>call("read_mutant",{id,offset}),/offset/);
  }
});

test("no mutant selector is advertised for an empty plan",t=>{
  const {file}=fixture(t,"fn choose(x: i32) -> i32 { x }");
  const {tools,call}=openSession([file,"choose"]);
  assert.deepEqual(tools.map(t=>t.name),["mutation_plan","read_source"]);
  assert.deepEqual(call("mutation_plan",{}).plan.mutants,[]);
  assert.throws(()=>call("read_mutant",{id:"missing"}));
});

test("stdio advertises read-only tools and returns only protocol frames",t=>{
  const {file,dir}=fixture(t);
  const input=[
    {id:1,method:"initialize",params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"},
    {id:3,method:"tools/call",params:{name:"read_source"}},
    {id:4,method:"tools/call",params:{name:"read_source",arguments:{path:"another.rt"}}}
  ].map(msg=>JSON.stringify({jsonrpc:"2.0",...msg})+"\n").join("");
  const result=spawnSync(process.execPath,[require.resolve("./mcp"),file,"choose"],{cwd:dir,input,encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  const replies=result.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(replies.map(r=>r.id),[1,2,3,4]);
  assert.equal(replies[0].result.serverInfo.version,"0.12.0");
  const tools=replies[1].result.tools;
  assert.deepEqual(tools.map(t=>t.name),["mutation_plan","read_source","read_mutant"]);
  for(const t of tools) {
    assert.equal(t.inputSchema.additionalProperties,false);
    assert.deepEqual(t.annotations,{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false});
  }
  assert.equal(replies[2].result.structuredContent.sourceData,source);
  assert.equal(replies[3].result.isError,true);
  assert.deepEqual(fs.readdirSync(dir),["candidate.rt"]);
  assert.equal(fs.readFileSync(file,"utf8"),source);
});
