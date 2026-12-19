"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const test=require("node:test"),assert=require("node:assert/strict");
const {run}=require("./cli"),{exportCase}=require("./trial/replay");
const {snapshots}=require("./trial/pins.json");

function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"infer-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const write=(n,o)=>{const f=path.join(dir,n+".json");fs.writeFileSync(f,JSON.stringify(o));return f;};
  const files=k=>[write(k+"-src",exportCase("--packet",k)),snapshots[k].packet,write(k+"-pair",exportCase("--pair",k)),
    write(k+"-checks",exportCase("--checks",k)),snapshots[k].controls];
  return {write,files};
}
const command=args=>spawnSync(process.execPath,[require.resolve("./cli"),...args],{encoding:"utf8"});
test("agent CLI separates accepted probes, evidence holds, and invalid invocation",t=>{
  const {files}=fixture(t);
  const good=files("prune"),changed=files("P");
  assert.equal(command(["infer",...good]).status,0);
  const r=command(["infer",...changed]);
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout).withheld,["front"]);
  assert.equal(command(["infer",...good.slice(0,3)]).status,1);
  assert.equal(command(["infer",...good.slice(0,4)]).status,2);
  assert.equal(command(["infer",...changed.slice(0,2),...good.slice(2)]).status,2);
  assert.throws(()=>run(["brief",good[0],changed[1],"usage"]));
});
test("a new packet hash binds the edit and the private prompts stay separate",t=>{
  const {files,write}=fixture(t);
  const [src,pin]=files("prune");
  assert.equal(run(["inspect",src]).packetId,pin);
  const briefs=["rules","usage"].map(role=>run(["brief",src,pin,role]));
  assert.notEqual(briefs[0].promptSha256,briefs[1].promptSha256);
  assert.deepEqual(briefs[0].packet,briefs[1].packet);
  const {base,...spec}=require("./trial/edits.json").P;
  const revision=run(["inject",src,pin,write("edit",spec)]);
  assert.equal(revision.packetId,snapshots.P.packet);
  assert.equal(revision.synthetic,true);
  assert.equal(run(["inspect",src]).packetId,pin);
});
