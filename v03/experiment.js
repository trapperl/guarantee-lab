"use strict";
// Each generated spec is locked before opening a target. The old model files,
// legacy policy tables and recorded outputs do not supply the expected returns.
const assert = require("node:assert/strict");
const {prepare,jsCases,installedCases} = require("./public-specs.js");
const {assess,batch,python} = require("./source.js");

function sourcePair(spec,id,cache,record) {
  const {original} = require("../historical/js_reference.js");
  function run(revision) {
    const fn = original(id,revision,cache);
    const result = assess(spec,(a,b) => ({value:fn(a,b)}));
    const {args} = record.upstreamExample;
    return {...result,revision,example:{args,value:fn(...args)}};
  }
  const before = run(record.parent), after = run(record.fix);
  // Compare against the published trigger only after both verdicts are computed.
  const w = record.upstreamExample;
  const index = w.args[0]*256 + w.args[1];
  const reproduced = spec.indices.includes(index) && spec.expected[index] === w.after &&
    before.example.value === w.before && after.example.value === w.after && w.before !== w.after;
  const ok = before.verdict === "block" && after.verdict === "match" && reproduced &&
    before.inputs === record.inputs && before.differences === record.differences;
  return {before,after,reproduced,ok};
}

function run(cachePath) {
  const {specs,artifacts} = prepare();
  assert.deepEqual(artifacts,require("./specs.json"),"Generated specs differ from the reviewed snapshot");
  const records = require("../historical/cases.json");
  const {readCache} = require("../historical/js_reference.js");
  let cache, cacheError;
  try { cache = readCache(cachePath); } catch (e) { cacheError = e; }
  const pairs = [], installed = [];
  for (const [id,s] of specs) {
    const info = {id,policySha256:s.meta.policySha256};
    const record = records.find(c => c.id === id);
    const js = jsCases.includes(id);
    try {
      if (js) {
        if (cacheError) throw cacheError;
        pairs.push({...info,project:record.project,...sourcePair(s,id,cache,record)});
      } else {
        const response = python("installed.py",[id],{indices:s.indices});
        const result = batch(s,response);
        const ok = result.verdict === "match" && result.inputs === record.inputs;
        installed.push({...info,runtime:response.runtime,library:response.library,...result,ok});
      }
    } catch (e) {
      (js ? pairs : installed).push({...info,ok:false,verdict:"unassessed",reason:e.message});
    }
  }
  const summary = {
    pairs:jsCases.length, reproduced:pairs.filter(p => p.ok).length,
    inputsPerRevision:pairs.reduce((n,p) => n+(p.before?.inputs ?? 0),0),
    beforeDifferences:pairs.reduce((n,p) => n+(p.before?.differences ?? 0),0),
    afterDifferences:pairs.reduce((n,p) => n+(p.after?.differences ?? 0),0),
    installed:installedCases.length, installedMatched:installed.filter(r => r.ok).length,
    installedInputs:installed.reduce((n,r) => n+(r.inputs ?? 0),0),
    unassessed:[...pairs,...installed].filter(r => r.verdict === "unassessed").length
  };
  return {format:"guarantee-lab-public-replay/0.3",node:process.version,nativeProof:"not-run",
    summary,pairs,installed,ok:[...pairs,...installed].every(r => r.ok)};
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw Error("Use node v03/experiment.js CACHE_DIRECTORY");
    const r = run(process.argv[2]);
    console.log(JSON.stringify(r,null,2));
    if (!r.ok) process.exitCode = r.summary.unassessed ? 2 : 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
module.exports = {sourcePair,run};
