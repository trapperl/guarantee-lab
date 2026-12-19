"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const os=require("node:os");
const fs=require("node:fs");
const {spawnSync}=require("node:child_process");
const {env,read}=require("../v05/trial/fixture.js");

test("a valid review never turns a failed source check into exit zero",t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gl-status-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function run(name,src,settings=env) {
    const file=path.join(dir,name);
    fs.writeFileSync(file,src);
    const r=spawnSync(process.execPath,[path.join(__dirname,"cli.js"),"check",file],
      {encoding:"utf8",env:settings,timeout:60000});
    assert.ifError(r.error);
    return {status:r.status,report:JSON.parse(r.stdout),detail:r.stderr};
  }
  const good=run("fit.ts",read("fit.ts"));
  assert.equal(good.status,0);
  assert.equal(good.report.verdict,"match");
  const bad=run("fit.ts",require("../v05/games/attacks.json").boundary.source);
  assert.equal(bad.status,1);
  assert.equal(bad.report.reviewId,good.report.reviewId);
  assert.equal(bad.report.verdict,"block");
  assert.match(bad.detail,/127, 128/);
  const contract=run("fit.rt",read("fit.rt").replace("result ≡ 2","result ≡ 1"));
  assert.equal(contract.status,1);
  assert.match(contract.detail,/fit\(0, 0\)/);
  const missing=run("fit.ts",read("fit.ts"),{});
  assert.equal(missing.status,2);
  assert.equal(missing.report.verdict,"unassessed");
});
