"use strict";
const assert=require("node:assert/strict");
const {digest}=require("../loop");

// Regression controls include an intentionally red job. Pin the actual
// evidence, including failures, without treating it as a successful proof run.
function extract(log) {
  return log.split(/\r?\n/).map(line=>line.replace(/^\uFEFF?(?:\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z )?/,""))
    .filter(line=>/^(?:ISOLATED |BAZEL_EXIT |PROVING |PROVED |ok\s|FAILED\s|panicked at |assertion failed: |\d+ passed|=====|INFO: Build completed|Executed |\/\/compiler|##\[error\])/.test(line))
    .join("\n")+"\n";
}
function outcomes(block) {
  const good=[...block.matchAll(/^ok\s+(\S+)$/gm)].map(m=>m[1]);
  const failed=[...block.matchAll(/^FAILED\s+(\S+): panicked$/gm)].map(m=>m[1]);
  assert.equal(digest([...good,...failed].sort()),"d79f0a86636de704e50fe74839d15aed0cc7bcff3f803bc4f7c0194180eda187");
  assert.ok(block.includes(good.length+" passed, "+failed.length+" failed\n"));
  return {passed:good.length,failed};
}
function contrast(log) {
  const block=extract(log);
  assert.equal(digest(block),"22d4b20b9641f53c17dfbd88dab415437a3835bd60352310331943b1fa875553","Changed contrast evidence");
  assert.equal([...block.matchAll(/^\/\/compiler\/syntax\/expand\S*_test\s+PASSED /gm)].length,2);
  assert.ok(block.includes("##[error]Process completed with exit code 3."));
  return {job:"failure",theorems:2,...outcomes(block)};
}
function isolated(log,probeLog) {
  const text=extract(log);
  assert.equal(digest(text),"215da7906f7d6d9956a9f7f150e060aa99118bbcefeb26f29e79f0b010c3a146","Changed isolated evidence");
  const rows=text.trim().split(/^ISOLATED /m).slice(1).map(block=>{
    const [variant,feature,sha]=block.split("\n",1)[0].split(" ");
    assert.ok(probeLog.includes("SOURCE "+variant+" "+feature+" "+sha));
    const result=outcomes(block);
    const exit=result.failed.length?3:0;
    assert.ok(block.trim().endsWith("BAZEL_EXIT "+variant+" "+feature+" "+exit));
    return {variant,feature,sha,...result};
  });
  assert.equal(new Set(rows.map(r=>r.sha)).size,6);
  return rows;
}
module.exports={contrast,isolated};
