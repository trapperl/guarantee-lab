#!/usr/bin/env node
"use strict";

// This is a host-side build report. Only use trusted executables, a clean
// upstream checkout and a fresh worker. No release decisions are made here.
const fs = require("node:fs");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const pin = require("./upstream.json");
const {cases, hash} = require("./cases");

function command(cwd, file, args) {
  const r = spawnSync(file, args, {cwd, encoding:"utf8", maxBuffer:16*1024*1024});
  if (r.error) throw r.error;
  if (r.signal || r.status === null) throw Error(file + " interrupted " + r.signal);
  return {code:r.status, log:[r.stdout,r.stderr].filter(Boolean).join("\n")};
}

function toolchain(cwd) {
  const binary = path.join(cwd, "build/rattle");
  if (!fs.existsSync(binary)) throw Error("Missing build/rattle in the supplied Rattle workspace");
  fs.accessSync(binary, fs.constants.X_OK);
  const git = (...args) => {
    const r = command(cwd, "git", args);
    if (r.code) throw Error("Cannot inspect the upstream checkout. " + r.log);
    return r.log.trim();
  };
  if (git("rev-parse","HEAD") !== pin.revision || git("rev-parse","--show-prefix") !== "rattle/")
    throw Error("Use the inner rattle/ directory at " + pin.revision);
  if (git("status","--porcelain","--untracked-files=normal","--",".","../antt","../x86-model"))
    throw Error("The Rattle, AnTT or x86-model checkout has local changes");
  const bazel = command(cwd, "bazel", ["--version"]);
  if (bazel.code || bazel.log.split("\n")[0].trim() !== "bazel " + pin.bazel)
    throw Error("Expected Bazel " + pin.bazel + ". " + bazel.log);
  return {revision:pin.revision, bazel:pin.bazel, compilerSha256:hash(fs.readFileSync(binary))};
}

function artifacts(stem) {
  const outputs = {};
  for (const ext of ["rti","rto","contracts","theorem","typing"]) {
    const file = stem + "." + ext;
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) continue;
    const bytes = fs.readFileSync(file);
    if (bytes.length) outputs[ext] = {bytes:bytes.length, sha256:hash(bytes)};
  }
  return outputs;
}

function judge(record, result, outputs) {
  const complete = ["rti","rto","contracts","theorem","typing"].every(k => outputs[k]);
  const goals = [];
  let namedFailure = false;
  for (const line of result.log.split(/\r?\n/)) {
    if (/has goals that|^ERROR:|^error:/.test(line))
      namedFailure = line.includes("`" + record.fn + "`") &&
        /has goals that (?:its tactic doesn't prove|proofs\/ doesn't answer)/.test(line);
    if (namedFailure && /\bgoal \S+, line \d+/.test(line)) goals.push(line);
  }
  let native = "build-failed";
  if (result.code === 0) native = complete ? "proved" : "missing-evidence";
  else if (result.code === 1 && outputs.rti && outputs.rto && outputs.contracts &&
           !outputs.theorem && !outputs.typing && goals.length)
    native = "open-goal";
  return {...record, native, asExpected:native === record.expectedNative,
    bazelExit:result.code, outputs, goals:goals.slice(0,10), logSha256:hash(result.log)};
}

function buildOne(cwd, temp, program) {
  const dir = path.join(temp, program.name);
  const files = {"src/lib.rt":program.source, "proofs/Lib.antt":program.proof, "BUILD.bazel":program.build};
  for (const [name,contents] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, contents, {flag:"wx"});
  }
  const pkg = path.relative(cwd, dir);
  const target = "//" + pkg + ":" + program.name;
  console.error("Building " + target);
  // Preserve upstream's required options without inheriting user bazelrc
  // overrides. Avoid recorded proof outputs and code-only output groups.
  const result = command(cwd, "bazel", [
    "--ignore_all_rc_files","build","--keep_going","--jobs=2","--color=no","--noshow_progress",
    "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
    "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off", target
  ]);
  console.error(result.log);
  for (const [name,contents] of Object.entries(files)) {
    if (fs.readFileSync(path.join(dir,name),"utf8") !== contents)
      throw Error("Build inputs changed for " + program.name);
  }
  const outputs = artifacts(path.join(cwd, "bazel-bin", pkg, program.name));
  return judge(program.record, result, outputs);
}

function main(args) {
  const programs = cases();
  const report = {
    format:"guarantee-lab-native/0.8", releaseAuthorized:false,
    status:"not-run", upstream:pin.revision, targets:programs.map(p => ({...p.record, native:"not-run"}))
  };
  if (args.length===1 && args[0]==="plan") return report;
  try {
    if (args.length!==2 || args[0]!=="verify")
      throw Error("Use node v08/native.js plan or node v08/native.js verify PATH_TO_RATTLE_WORKSPACE");
    const cwd = fs.realpathSync(args[1]);
    report.toolchain = toolchain(cwd);
    const temp = fs.mkdtempSync(path.join(cwd,"guarantee_lab_"));
    try {
      for (const [index,program] of programs.entries()) {
        const entry = buildOne(cwd, temp, program);
        report.targets[index] = entry;
        console.error(entry.name + " native=" + entry.native + " preview=" + entry.preview);
        // A common dependency failure would otherwise be retried for every
        // target. Preserve the first log and leave unattempted cases explicit.
        if (entry.native==="build-failed" && !Object.keys(entry.outputs).length) break;
      }
    } finally {
      fs.rmSync(temp, {recursive:true, force:true});
    }
    const after = toolchain(cwd);
    if (after.compilerSha256 !== report.toolchain.compilerSha256)
      throw Error("The compiler changed during verification");
    report.status = report.targets.every(t => t.asExpected) ? "reproduced" : "incomplete";
  } catch (error) {
    for (const t of report.targets) {
      if (t.native !== "not-run") {
        t.native = "untrusted";
        t.asExpected = false;
      }
    }
    report.status = "unavailable";
    report.reason = error.message;
  }
  return report;
}

if (require.main===module) {
  try {
    const report = main(process.argv.slice(2));
    console.log(JSON.stringify(report,null,2));
    process.exitCode = report.status==="unavailable" ? 2 : report.status==="incomplete" ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
module.exports = {main, judge, artifacts, toolchain, buildOne};
