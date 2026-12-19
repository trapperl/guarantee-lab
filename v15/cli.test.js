"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const test=require("node:test"),assert=require("node:assert/strict");
const {run}=require("./cli");
const {brief,digest}=require("./brief");

function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v15-cli-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,value){
    const file=path.join(dir,name+".json");
    fs.writeFileSync(file,JSON.stringify(value));
    return file;
  }
  const packet={subject:"queue",revision:"r1",
    questions:[{id:"size",question:"What is the default capacity?",format:"decimal"}],
    sources:[
      {id:"D1",kind:"docs",origin:"README",text:"The default capacity is 4."},
      {id:"C1",kind:"caller",origin:"app.js",text:"expect(queue().capacity).toBe(4)"},
      {id:"T1",kind:"test",origin:"test.js",text:"assert.equal(queue().capacity, 4)"}
    ]};
  return {write,packet,file:write("packet",packet),pin:digest(packet)};
}

const command=args=>spawnSync(process.execPath,[require.resolve("./cli"),...args],{encoding:"utf8"});

test("inspect, role-specific briefs and literal edits bind to the same packet",t=>{
  const {write,packet,file,pin}=fixture(t);
  assert.deepEqual(run(["inspect",file]),{packetId:pin,subject:"queue",revision:"r1",questions:1,excerpts:3});
  for(const role of ["rules","usage"])
    assert.deepEqual(run(["brief",file,pin,role]),brief(packet,role));
  assert.throws(()=>run(["brief",file,pin,"other"]),/role/);
  const spec={source:"D1",before:"4",after:"5"};
  const edit=write("edit",spec);
  const revised=run(["inject",file,pin,edit]);
  assert.equal(revised.synthetic,true);
  assert.equal(revised.basePacketId,pin);
  assert.equal(revised.editSha256,digest(spec));
  assert.equal(revised.packet.sources[0].text,"The default capacity is 5.");
  assert.equal(revised.packetId,digest(revised.packet));
  assert.equal(fs.readFileSync(file,"utf8"),JSON.stringify(packet));
  const changed=write("changed",revised.packet);
  assert.throws(()=>run(["brief",changed,pin,"rules"]),/pin mismatch/);
  assert.throws(()=>run(["inject",changed,pin,edit]),/pin mismatch/);
});

test("infer distinguishes checked support, missing checks, stale pins and incomplete input",t=>{
  const {write,packet,file,pin}=fixture(t);
  const readings=packet.sources.map(s=>({source:s.id,state:"asserts",values:["4"],reason:s.text}));
  const reviews=["rules","usage"].map(role=>({
    role,agent:"agent-"+role,promptSha256:brief(packet,role).promptSha256,
    findings:[{id:"size",requirement:"Default to four slots.",limit:"No explicit size.",readings}]
  }));
  const pair=write("pair",{packetId:pin,reviews});
  const checks={packetId:pin,checks:readings.map(r=>({id:"size",...r}))};
  const checkFile=write("checks",checks);
  const base=["infer",file,pin,pair];
  const checked=command([...base,checkFile,digest(checks)]);
  assert.equal(checked.status,0,checked.stderr);
  const report=JSON.parse(checked.stdout);
  assert.equal(report.version,"0.15.0");
  assert.equal(report.results[0].predicate.equals,"4");
  const unchecked=command(base);
  assert.equal(unchecked.status,1,unchecked.stderr);
  assert.deepEqual(JSON.parse(unchecked.stdout).withheld,["size"]);
  const stale=digest("old");
  const staleChecks={...checks,packetId:stale};
  for(const args of [[...base,checkFile],[...base,checkFile,stale],["infer",file,stale,pair],
    [...base,write("stale-checks",staleChecks),digest(staleChecks)],
    ["infer",file,pin,write("old",{packetId:stale,reviews})]]){
    const rejected=command(args);
    assert.equal(rejected.status,2);
    assert.equal(rejected.stdout,"");
  }
});

test("invalid invocations and parser errors never print input data",t=>{
  const {file}=fixture(t);
  for(const args of [[],["inspect",file,"extra"],["infer",file,"pin",file,"","pin"]])
    assert.throws(()=>run(args),/v15\/cli\.js/);
  fs.writeFileSync(file,"private host data");
  const result=command(["inspect",file]);
  assert.equal(result.status,2);
  assert.equal(result.stdout,"");
  assert.equal(result.stderr.trim(),"Invalid JSON input");
});
