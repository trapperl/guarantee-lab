"use strict";
const {spawnSync} = require("node:child_process");
const path = require("node:path");
const {compare} = require("../compare.js");
const {digest} = require("./spec.js");
const {readJavaScript} = require("./javascript.js");

function python(script,args,request) {
  const process = spawnSync("python3",["-I","-B",path.join(__dirname,script),...args],{
    input:JSON.stringify(request),encoding:"utf8",maxBuffer:4*1024*1024,timeout:30000
  });
  if (process.error) throw process.error;
  if (!process.stdout) throw Error("Python adapter did not produce a result");
  const response = JSON.parse(process.stdout);
  if (process.status !== 0 || response.error) throw Error(response.error || "Python adapter failed");
  return response;
}

// Compare only in-scope returns. A complete run is required for both verdicts.
function assess(spec,get) {
  let first=null, differences=0, outOfRange=0;
  for (const [k,i] of spec.indices.entries()) {
    const a=i>>8, b=i&255;
    const {value,line} = get(a,b,k);
    if (!Number.isSafeInteger(value)) throw Error(`Missing or non-integer result at (${a}, ${b})`);
    if (value < 0 || value > 255) outOfRange++;
    if (value !== spec.expected[i]) {
      differences++;
      first ??= {args:[a,b],expected:spec.expected[i],actual:value,
        requirementLine:spec.ruleLine(i),sourceLine:line ?? null};
    }
  }
  return {verdict:differences ? "block" : "match",inputs:spec.indices.length,differences,outOfRange,first};
}

function batch(spec,{values,lines}) {
  if (!Array.isArray(values) || values.length !== spec.indices.length ||
      (lines !== undefined && (!Array.isArray(lines) || lines.length !== values.length))) {
    throw Error("Incomplete adapter result");
  }
  return assess(spec,(_a,_b,k) => ({value:values[k],line:lines?.[k]}));
}

function checkSource(spec,source,language) {
  const {function:name,parameters} = spec.policy;
  let result;
  if (language === "py") {
    const response = python("python_source.py",[name,...parameters],{source,indices:spec.indices});
    result = batch(spec,response);
  } else if (language === "js" || language === "ts") {
    const run = readJavaScript(source,name,parameters,language);
    result = assess(spec,(a,b) => run(a,b));
    if (result.first) {
      const path = [];
      run(...result.first.args,path);
      if (path.length) result.first.branches = path;
    }
  } else if (language === "rt") {
    // Preserve v0.2 contract, domain and body findings, including review.
    const r = compare(spec.policy,source);
    result = {verdict:r.verdict,inputs:r.policyInputs,differences:r.differingPairs,
      counts:r.counts,witnesses:r.witnesses,local:r.local};
  } else {
    throw Error("Supported source extensions are .py, .js, .ts and .rt");
  }
  return {...spec.meta, format:"guarantee-lab-check/0.3",function:name,parameters,
    sourceSha256:digest(source),language,method:language==="rt"?"contract and body":"static interpretation",
    ...result};
}

module.exports = {checkSource,assess,batch,python};
