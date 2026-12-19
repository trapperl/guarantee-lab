"use strict";

const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {build} = require("./native");
const {generate} = require("./rules");

function workspace(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "gl-native-"));
  t.after(() => fs.rmSync(cwd, {recursive:true, force:true}));
  for (const file of ["bazel/rules.bzl", "build/rattle"]) {
    fs.mkdirSync(path.dirname(path.join(cwd, file)));
    fs.writeFileSync(path.join(cwd, file), "");
  }
  return cwd;
}

test("native runner stages the five sources and preserves Bazel failure status", t => {
  const cwd = workspace(t);
  const read = p => fs.readFileSync(path.join(__dirname, p), "utf8");
  const expected = {
    gl_overlap: read("overlap/src/lib.rt"),
    gl_rule: read("trial/rule.rt"),
    gl_swap: read("swap/src/lib.rt"),
    gl_overlap_generated: generate(read("examples/overlap/rules.txt")),
    gl_swap_generated: generate(read("examples/swap/rules.txt"))
  };
  const code = build(cwd, (exe, args, options) => {
    assert.equal(exe, "bazel");
    assert.equal(options.cwd, fs.realpathSync(cwd));
    assert.deepEqual(args.slice(0,2), ["build","--keep_going"]);
    const names = args.slice(2).map(target => {
      const [,dir,name] = /^\/\/(guarantee_lab_\w+\/(gl_\w+)):\2$/.exec(target);
      const file = sub => fs.readFileSync(path.join(cwd, dir, sub), "utf8");
      assert.equal(file("src/lib.rt"), expected[name]);
      assert.match(file("proofs/Lib.antt"), /auto as default_tactic/);
      assert.ok(file("BUILD.bazel").includes('rattle_library(name = "' + name + '")'));
      return name;
    });
    assert.deepEqual(names.sort(), Object.keys(expected).sort());
    return {status:1};
  });
  assert.equal(code, 1);
  assert.deepEqual(fs.readdirSync(cwd).sort(), ["bazel","build"]);
});

test("missing compiler and missing Bazel cannot produce a successful native build", t => {
  const cwd = workspace(t);
  assert.throws(() => build(cwd, () => ({error: Error("missing Bazel")})), /missing Bazel/);
  assert.deepEqual(fs.readdirSync(cwd).sort(), ["bazel","build"]);
  fs.unlinkSync(path.join(cwd, "build/rattle"));
  assert.throws(() => build(cwd, () => assert.fail()), /Missing build\/rattle/);
});
