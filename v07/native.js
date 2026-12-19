#!/usr/bin/env node
"use strict";

// Run only against a trusted, bootstrapped upstream rattle/ workspace.
// The command passes through Bazel diagnostics and status. It has no
// connection to the host's approval or release logic.
const fs = require("node:fs");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const {generate} = require("./rules");
const read = file => fs.readFileSync(path.join(__dirname, file), "utf8");

function build(workspace, run = spawnSync) {
  const cwd = fs.realpathSync(workspace);
  for (const file of ["bazel/rules.bzl", "build/rattle"]) {
    if (!fs.existsSync(path.join(cwd, file)))
      throw Error("Expected a bootstrapped rattle/ directory. Missing " + file);
  }
  const packages = [
    ["overlap", "gl_overlap", read("overlap/src/lib.rt")],
    ["overlap", "gl_rule", read("trial/rule.rt")],
    ["swap", "gl_swap", read("swap/src/lib.rt")],
    ...["overlap","swap"].map(name => [name, "gl_" + name + "_generated",
      generate(read("examples/" + name + "/rules.txt"))])
  ];
  const temp = fs.mkdtempSync(path.join(cwd, "guarantee_lab_"));
  try {
    const targets = packages.map(([template, name, source]) => {
      const dir = path.join(temp, name);
      fs.mkdirSync(path.join(dir, "src"), {recursive:true});
      fs.mkdirSync(path.join(dir, "proofs"));
      fs.writeFileSync(path.join(dir, "src/lib.rt"), source);
      fs.writeFileSync(path.join(dir, "proofs/Lib.antt"), read(template + "/proofs/Lib.antt"));
      const spec = read(template + "/BUILD.bazel");
      fs.writeFileSync(path.join(dir, "BUILD.bazel"), spec.replace('"gl_' + template + '"', '"' + name + '"'));
      return "//" + path.basename(temp) + "/" + name + ":" + name;
    });
    const result = run("bazel", ["build", "--keep_going", ...targets], {cwd, stdio:"inherit"});
    if (result.error) throw result.error;
    if (result.status === null) throw Error("Bazel interrupted by " + result.signal);
    return result.status;
  } finally {
    fs.rmSync(temp, {recursive:true, force:true});
  }
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw Error("Use node v07/native.js PATH_TO_RATTLE_WORKSPACE");
    process.exitCode = build(process.argv[2]);
  } catch (error) {
    console.error("Native build unavailable. " + error.message);
    process.exitCode = 2;
  }
}
module.exports = {build};
