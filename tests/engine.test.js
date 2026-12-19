"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
const {analyze, parse, inspect} = require("../engine.js");
const root = path.resolve(__dirname, "..");
const fixture = name => readFileSync(path.join(root, "examples", name + ".rt"), "utf8");
const build = (post, body = "x", pre = "") =>
  "#[total]\npub fn demo(x: u8, y: u8) -> u8\n" + pre + "\nensures { " + post + " }\n{ " + body + " }\n";
const cli = (...args) => {
  const result = spawnSync(process.execPath, ["check.js", ...args], {cwd: root, encoding: "utf8"});
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
};
const allReturns = Array.from({length: 256}, (_, i) => i);
const expand = ranges => ranges.flatMap(([a, b]) => allReturns.slice(a, b + 1));

test("the action set handles both sides of each comparison, including 0 and 255", () => {
  for (const [post, oracle] of [
    ["result < x",  (x, r) => r < x],
    ["result ≤ x",  (x, r) => r <= x],
    ["result ≡ x",  (x, r) => r === x],
    ["x < result",  (x, r) => x < r],
    ["x ≤ result",  (x, r) => x <= r],
    ["x ≡ result",  (x, r) => x === r],
    ["result ≡ result", () => true],
    ["result ≤ result", () => true],
    ["result < result", () => false],
    ["x < 2", x => x < 2],
    ["(result < 2) ⊎ (x ≤ result)", (x, r) => r < 2 || x <= r],
    ["(x ≤ result) × (result ≤ 254)", (x, r) => x <= r && r <= 254],
    ["(x < 10) → (result ≡ x)", (x, r) => x >= 10 || r === x],
    ["(result < x) → (result ≡ 0)", (x, r) => r >= x || r === 0],
  ]) {
    const model = parse(build(post));
    for (const x of [0, 1, 2, 5, 10, 120, 254, 255]) {
      const inspected = inspect(model, x, 0);
      assert.deepEqual(expand(inspected.permitted), allReturns.filter(r => oracle(x, r)), post + " at " + x);
      assert.equal(inspected.failed.length, oracle(x, inspected.returned) ? 0 : 1);
    }
  }
});

test("the implementation supports all six comparisons and nested branches", () => {
  for (const [cmp, table] of [
    ["<", [1,0,0]], ["<=", [1,1,0]], [">", [0,0,1]],
    [">=", [0,1,1]], ["==", [0,1,0]], ["!=", [1,0,1]],
  ]) {
    const model = parse(build("result ≤ 1", "if x " + cmp + " y { 1 } else { 0 }"));
    assert.deepEqual([0,1,2].map(x => inspect(model,x,1).returned), table);
  }
  const nested = parse(build("result ≤ 255", "if x < y { 0 } else { if x == y { 1 } else { 255 } }"));
  assert.deepEqual([0,1,2].map(x => inspect(nested,x,1).returned), [0,1,255]);
});

test("missing requirements are distinct from implementation failures", () => {
  const a = analyze(fixture("weak"));
  const b = analyze(fixture("weak_reject"));
  for (const f of [a,b]) {
    assert.equal(f.summary.inputs,65536);
    assert.equal(f.summary.triples,16777216);
    assert.equal(f.summary.ambiguous,65025);
    assert.equal(f.summary.violations,0);
    assert.deepEqual(f.summary.issues,["multiple-outputs"]);
    assert.equal(f.summary.pass,false);
    assert.equal(f.summary.nativeProof,"not-run");
    assert.equal(f.grid[0],1);
    assert.equal(f.grid[257],2);
    assert.deepEqual(f.summary.witnesses.ambiguous.args,[1,1]);
    assert.deepEqual(f.summary.witnesses.ambiguous.permitted,[[0,1]]);
  }
  assert.equal(a.inspect(1,1).returned,1);
  assert.equal(b.inspect(1,1).returned,0);
  assert.equal(analyze(fixture("fill")).summary.ambiguous,32385);
});

test("contradictions, excluded inputs and violating code give distinct witnesses", () => {
  const bad = analyze(fixture("reject"));
  assert.deepEqual(bad.summary.witnesses.violation,
    {args:[1,1],returned:0,permitted:[[1,1]],failed:["fill"]});
  assert.equal(bad.grid[257],4);
  assert.equal(bad.summary.violations,32640);
  assert.equal(bad.summary.clauses.find(c=>c.name==="fill").violations,32640);
  const clash = analyze(fixture("conflict"));
  assert.equal(clash.summary.impossible,32640);
  assert.equal(clash.grid[257],3);
  assert.deepEqual(clash.summary.witnesses.impossible.permitted,[]);
  assert.deepEqual(clash.inspect(1,1).failed,["closed"]);
  const empty = analyze(fixture("empty"));
  assert.equal(empty.summary.inputs,0);
  assert.equal(empty.summary.excluded,65536);
  assert.deepEqual(empty.summary.issues,["empty-domain"]);
  assert.equal(empty.summary.pass,false);
  assert.deepEqual(empty.inspect(1,1),{args:[1,1],excluded:true});
  assert.equal(empty.grid[257],0);
});

test("baseline compares semantics, including changes to the input domain", () => {
  const before = fixture("group"), after = fixture("split");
  assert.equal(analyze(after).summary.pass,true);
  const s = analyze(after,before).summary;
  assert.equal(s.changed,32385);
  assert.deepEqual(s.issues,["policy-change"]);
  assert.deepEqual(s.witnesses.changed.before.args,[1,2]);
  assert.deepEqual(s.witnesses.changed.before.permitted,[[0,0]]);
  assert.deepEqual(s.witnesses.changed.after.permitted,[[1,1]]);
  assert.equal(s.pass,false);
  const equivalent = before.replace("if requested <= available { requested } else { 0 }","if available < requested { 0 } else { requested }");
  assert.equal(analyze(equivalent,before).summary.pass,true);
  const narrow = before.replace("ensures capacity", "requires { 0 < requested }\n    ensures capacity");
  const d = analyze(narrow,before).summary;
  assert.equal(d.changed,256);
  assert.equal(d.witnesses.changed.after.excluded,true);
  assert.equal(analyze(before,narrow).summary.changed,256);
  assert.throws(()=>analyze(after,fixture("weak")),/baseline/i);
  assert.throws(()=>analyze(after,fixture("max")),/baseline/i);
});

test("non-booking functions and named or unnamed clauses work", () => {
  assert.equal(analyze(fixture("max")).summary.pass,true);
  const picked = analyze(build("result ≡ x","x","requires { x ≤ y }"));
  assert.equal(picked.summary.inputs,32896);
  assert.equal(picked.summary.unique,32896);
  assert.deepEqual(picked.inspect(255,254), {args:[255,254],excluded:true});
  assert.deepEqual(picked.inspect(255,255).permitted, [[255,255]]);
  for(const x of [-1,256,1.1,"1",NaN,null]) {
    assert.throws(()=>picked.inspect(x,1));
    assert.throws(()=>picked.inspect(1,x));
  }
});

test("unknown syntax, oversize files, duplicate names and malformed claims fail closed", () => {
  const good = build("result ≡ x");
  let nested = "x";
  for(let n=0;n<9;n++) nested="if x < y { x } else { "+nested+" }";
  for (const text of [
    "",good.repeat(2), good.replace("#[total]",""), good.replace("u8","u16"),
    good.replace("y: u8","x: u8"), good.replace("x: u8","result: u8"),
    good.replace("ensures { result ≡ x }",""),good.replace("ensures","requires { result ≡ x } ensures"),
    good.replace("ensures","ensures { result ≡ x } ensures"),
    good.replace("ensures","ensures a { result ≡ x } ensures a { result ≡ x } ensures"),
    good.replace("ensures","ensures first { result ≡ x } requires { x ≤ y } ensures"),
    good + " // trailing",good + ";",good + " ".repeat(16385),
    build("result == 0"),build("result ≡ 256"),build("result ≡ 01"),build("result ≡ z"),
    build("result ≡ x","return x"), build("result ≡ x","result"),
    build("result ≡ x","x + 1"), build("result ≡ x","if x ≡ y { x } else { y }"),
    build("result ≡ x",nested),
    build("result ≡ x","x",Array.from({length:16},(_,i)=>"requires p"+i+" { x ≤ y }").join("\n")),
  ]) assert.throws(()=>parse(text), undefined, text.substring(0,100));
});

test("CLI distinguishes a pass, a policy hold and a malformed request", () => {
  assert.equal(cli("--help").status,0);
  assert.equal(cli("examples/reject.rt","--help").status,2);
  const pass=cli("examples/group.rt");
  assert.equal(pass.status,0);
  assert.match(pass.stdout,/PASS/);
  const hold=cli("--json","--baseline","examples/group.rt","examples/split.rt");
  assert.equal(hold.status,1);
  const data=JSON.parse(hold.stdout);
  assert.equal(data.changed,32385);
  assert.equal(data.source,fixture("split"));
  assert.equal(data.baseline,fixture("group"));
  assert.equal(cli("examples/reject.rt").status,1);
  for(const args of [[],["missing.rt"],["--bad"],["--baseline"],["--baseline","examples/reject.rt","examples/split.rt"],["examples/group.rt","examples/split.rt"]]) {
    const r=cli("--json",...args);
    assert.equal(r.status,2);
    assert.equal(JSON.parse(r.stdout).pass,false);
  }
});
