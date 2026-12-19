"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {generate} = require("../v07/rules");
const {analyze} = require("../v07/analyze");

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const read = name => fs.readFileSync(path.join(__dirname, "../v07", name), "utf8");

// Always build the actual output of the generator. The hand-written version
// supplies the separate reference for generated source, and vice versa.
function cases() {
  const programs = [];
  for (const model of ["overlap", "swap"]) {
    const rules = read("examples/" + model + "/rules.txt");
    const generated = generate(rules);
    const manual = read(model + "/src/lib.rt");
    const proof = read(model + "/proofs/Lib.antt");
    function add(name, source, reference, expectedPreview, expectedNative) {
      const audit = analyze(source, reference);
      if (audit.verdict !== expectedPreview)
        throw Error("Unexpected requirement comparison for " + name + " (" + audit.verdict + ")");
      const build = 'load("//bazel:rules.bzl", "rattle_library")\n\n' +
        'rattle_library(name = "' + name + '", proved = True, proves_on_build = True, sliced = False)\n';
      programs.push({
        name, source, proof, build,
        record: {
          name, fn:audit.fn, expectedNative, preview:audit.verdict,
          inputs:audit.inputs, extraChoices:audit.counts.extraChoices,
          wrongReturn:audit.counts.wrongReturn,
          sha256:{source:hash(source), proof:hash(proof), build:hash(build),
            rules:hash(rules), comparison:hash(reference)}
        }
      });
    }
    add("gl_" + model + "_generated", generated, manual, "match", "proved");
    add("gl_" + model, manual, generated, "match", "proved");
    if (model === "overlap") {
      add("gl_rule", read("trial/rule.rt"), generated, "match", "proved");
      // Both controls should satisfy their *own* contracts, despite failing
      // the separate requirement. Neither is eligible for product approval.
      for (const control of ["gap","agreement"]) {
        add("gl_" + control, read("examples/overlap/" + control + ".rt"),
          generated, "block", "proved");
      }
    } else {
      add("gl_invalid", read("examples/swap/bug.rt"), generated, "block", "open-goal");
    }
  }
  return programs;
}
module.exports = {cases, hash};
