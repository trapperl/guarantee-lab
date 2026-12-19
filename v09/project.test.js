"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const {scan}=require("./audit");
const {openSession}=require("./mcp");
const {limits}=require("./project");
const good="#[total] pub fn keep(x:u8) -> u8 ensures {result ≡ x} { x }";
const loose="pub fn limit(x:u32) -> u32 requires valid { x < 100 } ensures low { x < 9 → result ≡ 0 } ensures bit { result < 2 } { complex(x) }";
function tmp(t,src) {
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"gl-scan-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,"src"));
  if(src!==undefined) fs.writeFileSync(path.join(dir,"src/lib.rt"),src);
  return dir;
}
function cli(dir,...args) {
  const p=spawnSync(process.execPath,["scan.js",dir,...args],{cwd:__dirname,encoding:"utf8",timeout:20000});
  assert.ifError(p.error);
  return {status:p.status,data:args.includes("--json")?JSON.parse(p.stdout):p.stdout};
}

test("project scan has stable relative locations, visibility and explicit dialect scope",t=>{
  const dir=tmp(t,"fn private(x:u8)->u8 {x}\n"+good+"\nmod sample { pub fn a(x:u8) -> u8 {x} }");
  fs.writeFileSync(path.join(dir,"local.rs"),"pub fn b()->bool { true }");
  fs.writeFileSync(path.join(dir,"build.js"),"throw Error('should never run')");
  fs.writeFileSync(path.join(dir,".gitignore"),"src/lib.rt\n");
  const r=scan(dir).report;
  assert.deepEqual(r,scan(dir).report);
  assert.equal(r.coverage.selected,2);
  assert.equal(r.coverage.outsideVisibility,1);
  assert.deepEqual(r.findings.map(f=>[f.rule,f.file,f.line]),[["missing-postcondition","src/lib.rt",3]]);
  assert.equal(scan(dir,{all:true,rust:true}).report.coverage.selected,4);
  assert.equal(r.releaseAuthorized,false);
  assert.equal(r.nativeProof,"not-run");
  assert.ok(!JSON.stringify(r).includes(dir));
});

test("report a witness without using the body and explain the excluded inputs",t=>{
  const dir=tmp(t,loose);
  const project=scan(dir);
  const [f]=project.report.findings;
  assert.equal(f.rule,"multiple-results");
  assert.deepEqual(f.args,[9]);
  assert.deepEqual(f.allowed,[0,1]);
  assert.equal(project.report.coverage.bodiesChecked,0);
  assert.deepEqual(project.evaluate(f.id,[100],[0]).excludedBy,["valid"]);
  const c=project.evaluate(f.id,[8],[0,1,2]);
  assert.deepEqual(c.results.map(r=>r.failed),[[],["low"],["low","bit"]]);
  assert.equal(project.evaluate(f.id,[9],[-1]).status,"unknown");
  assert.deepEqual(project.detail(f.id).sourceData.clauses.map(c=>c.name),["valid","low","bit"]);
});

test("an ambiguity does not hide a contradictory case or mix it with a feasible body repair",t=>{
  const dir=tmp(t,[
    "pub fn mixed(x:u8) -> u8 ensures { x ≡ 0 → ⊥ } { call(x) }",
    "#[total] pub fn bad(x:u8) -> u8",
    "ensures { x ≡ 0 → result ≡ 1 }",
    "ensures fixed { result ≡ 2 }",
    "{ 0 }"
  ].join("\n"));
  const r=scan(dir).report;
  assert.deepEqual(r.findings.filter(f=>f.fn==="mixed").map(f=>[f.rule,f.args]),
    [["inconsistent-contract",[0]],["multiple-results",[1]]]);
  const bad=r.findings.find(f=>f.rule==="implementation-mismatch");
  assert.equal(bad.count,255);
  assert.deepEqual(bad.args,[1]);
  assert.deepEqual(bad.failed,[{label:"fixed",line:4}]);
  assert.equal(bad.returnLine,5);
});

test("unsupported semantics, restricted effects and malformed labels never give a clean scan",t=>{
  const dir=tmp(t,[
    "pub fn fold(x:u8)->u8 ensures { result ≡ specs.fold x } { x }",
    "#[unconfined] pub fn read()->u8 { 0 }",
    "pub fn late(x:u8)->u8 ensures {result ≡ x} requires {0 < x} {x}",
    "pub fn dup(x:u8)->u8 ensures p {result ≡ x} ensures p {result ≡ x} {x}",
    "pub fn void() { }"
  ].join("\n"));
  const r=scan(dir).report;
  assert.equal(r.verdict,"unassessed");
  assert.equal(r.coverage.unresolved,5);
  assert.equal(r.findings.length,0);
  assert.ok(r.functions.every(f=>f.reason));
});

test("empty and one-way specifications, unreachable promises and empty scope have separate findings", t=>{
  const dir=tmp(t,[
    "pub fn no(x:u8)->u8 {x}",
    "pub fn weak(x:&mut Vec<u8>)->bool ensures { x.new ≡ x.old } { false }",
    "#[total] pub fn dormant(x:u8)->u8 ensures { result ≡ x } ensures unused { x < 0 → result ≡ 0 } { x }",
    "pub fn excluded(x:u8)->bool requires { x < 0 } ensures { result ≡ true } { true }"
  ].join("\n"));
  const r=scan(dir).report;
  assert.deepEqual(r.findings.map(f=>f.rule),["empty-scope","dead-promise","result-unmentioned","missing-postcondition"]);
  assert.equal(r.findings[1].line,3);
});

test("incomplete trees, malformed files and symlinks remain visible",t=>{
  const dir=tmp(t,good);
  assert.equal(scan(dir).report.verdict,"no-finding");
  fs.symlinkSync(path.join(dir,"src"),path.join(dir,"alias"));
  fs.writeFileSync(path.join(dir,"odd.rt"),Buffer.from([255]));
  fs.writeFileSync(path.join(dir,"large.rt"),Buffer.alloc(limits.fileBytes+1));
  fs.writeFileSync(path.join(dir,"broken.rt"),"pub fn broken(");
  const r=scan(dir).report;
  assert.equal(r.verdict,"unassessed");
  assert.equal(r.coverage.selected,1);
  assert.ok(r.warnings.some(w=>w.file==="alias"));
  assert.ok(r.warnings.some(w=>w.file==="odd.rt"));
  assert.ok(r.warnings.some(w=>w.file==="large.rt"));
  assert.ok(r.warnings.some(w=>w.file==="broken.rt"));
  assert.equal(scan(tmp(t)).report.verdict,"unassessed");
});

test("CLI statuses separate review, invalid requests, excluded inputs and point observations",t=>{
  const dir=tmp(t,loose);
  const r=cli(dir,"--json");
  assert.equal(r.status,1);
  const id=r.data.findings[0].id;
  assert.equal(cli(dir,"--case","src/lib.rt:1","[9]","[0,1]").status,0);
  assert.equal(cli(dir,"--case",id,"[100]","[0]").status,1);
  assert.equal(cli(dir,"--case",id,"[true]","[0]").status,2);
  assert.equal(cli(dir,"--case","../missing:1","[0]","[0]","--json").status,2);
  assert.equal(cli(dir,"--unexpected").status,2);
  assert.equal(cli(tmp(t,good)).status,0);
  assert.equal(cli(tmp(t)).status,2);
  assert.equal(cli(path.join(dir,"absent"),"--json").status,2);
});

test("MCP binds one immutable host scope, paginates and gives no file or approval arguments",t=>{
  const dir=tmp(t,loose+"\n"+good);
  const {call}=openSession(dir);
  const page=call("scan_project",{view:"functions",limit:1});
  assert.equal(page.nextOffset,1);
  const id=page.items[0].id;
  fs.writeFileSync(path.join(dir,"src/lib.rt"),good);
  assert.equal(call("scan_project",{}).snapshot,page.snapshot);
  assert.notEqual(openSession(dir).call("scan_project",{}).snapshot,page.snapshot);
  assert.equal(call("inspect_contract",{id}).review.fn,"limit");
  assert.equal(call("check_case",{id,args:[9],results:[0,1]}).results[1].allowed,true);
  for(const args of [{path:"../secret"},{releaseAuthorized:true},{view:"__proto__"},{limit:51},{offset:-1}])
    assert.throws(()=>call("scan_project",args));
  assert.throws(()=>call("inspect_contract",{id:"a".repeat(24)}));
  assert.throws(()=>call("check_case",{id,args:[9],results:[{}]}));
});

test("MCP stdio handles discovery and inspection using JSON-RPC",t=>{
  const dir=tmp(t,loose);
  const messages=[
    {id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"},
    {id:3,method:"tools/call",params:{name:"scan_project",arguments:{}}}
  ];
  const input=messages.map(m=>JSON.stringify({jsonrpc:"2.0",...m})).join("\n")+"\n";
  const p=spawnSync(process.execPath,["mcp.js",dir],{cwd:__dirname,encoding:"utf8",input,timeout:10000});
  assert.equal(p.status,0,p.stderr);
  const responses=p.stdout.trim().split("\n").map(JSON.parse);
  assert.deepEqual(responses[1].result.tools.map(t=>t.name),["scan_project","inspect_contract","check_case"]);
  assert.equal(responses[2].result.structuredContent.items[0].rule,"multiple-results");
});
