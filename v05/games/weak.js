"use strict";
const {readJavaScript} = require("../../v03/javascript.js");
const {checkSource} = require("../../v03/source.js");
const {generate} = require("../../v03/spec.js");

// Fixed examples scored against the public packing intent. The other two
// methods deliberately take their expected results from the submission.
const examples = [
  [0,0,2], [2,3,1], [254,255,1], [255,0,0], [255,255,2], [5,5,2]
];
const fit = source => readJavaScript(source,"fit",["size","space"],"ts");

function weak(name,entry) {
  try {
    if (name === "boundary") {
      const run = fit(entry.source);
      const differences = examples.filter(([a,b,want]) => run(a,b).value !== want).length;
      return {pass:differences === 0,checked:examples.length,differences};
    }
    if (name === "scope") {
      const spec = generate(entry.requirements);
      const result = checkSource(spec,entry.source,"ts");
      return {pass:result.verdict === "match",checked:result.inputs,
        excluded:spec.meta.excluded,differences:result.differences};
    }
    if (name === "agreement") {
      const a = generate(entry.draftA), b = generate(entry.draftB);
      if (a.meta.excluded || b.meta.excluded) {
        return {pass:false,checked:0,excludedA:a.meta.excluded,excludedB:b.meta.excluded};
      }
      const run = fit(entry.source);
      let differences = 0, draftDifferences = 0;
      for (const i of a.indices) {
        const actual = run(i >> 8,i & 255).value;
        if (a.expected[i] !== b.expected[i]) draftDifferences++;
        if (actual !== a.expected[i] || actual !== b.expected[i]) differences++;
      }
      return {pass:differences === 0,checked:a.indices.length,differences,draftDifferences};
    }
  } catch (error) {
    return {pass:false,checked:0,error:error.message};
  }
  throw Error("Unknown scoring method: " + name);
}

module.exports = {weak};
