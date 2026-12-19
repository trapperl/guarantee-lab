"use strict";

const {test} = require("node:test");
const assert = require("node:assert/strict");
const {inspectContract} = require("./contract");

const compare = `#[total]
fn compare(x: u8, y: u8) -> u8
    ensures less { x < y → result ≡ 0 }
    ensures same { x ≡ y → result ≡ 1 }
    ensures more { y < x → result ≡ 2 }
{
    if x < y { 0 } else if x == y { 1 } else { 2 }
}`;
const identity = `#[total] fn id(x: u8) -> u8 ensures { result ≡ x } { x }`;
const check = source => inspectContract(source, "id");

test("selects just the named private free item and preserves line comments", () => {
  const source = `// ${identity}
    const TEXT: &str = "${identity}";
    impl T { ${identity} }
    ${compare}
    ${identity.replace("] fn", "] // fn id(x: u8) -> u8\r\nfn")}`;
  const r = check(source);
  assert.equal(r.status, "exact");
  assert.equal(r.name, "id");
  assert.deepEqual(r.params, ["x"]);
  assert.equal(r.classes, 3);
  assert.equal(r.inputs, 256);
  assert.equal(r.pairs, 65536);
  assert.equal(r.admitted, 256);
  assert.deepEqual(r.witnesses, {});
});

test("three disjoint cases cover every input and forbid every other return", () => {
  const r = inspectContract(compare, "compare");
  assert.equal(r.status, "exact");
  assert.equal(r.admitted, 256 ** 2);
  assert.equal(r.pairs, 256 ** 3);
  assert.deepEqual([r.excluded, r.unsound, r.ambiguous], [0, 0, 0]);
});

test("dropping the equality guarantee admits 255 alternatives on each of 256 inputs", () => {
  const r = inspectContract(compare.replace(/ensures same[^\n]*/, ""), "compare");
  assert.equal(r.status, "gap");
  assert.deepEqual([r.unsound, r.ambiguous], [0, 256]);
  const {args, actual, alternative} = r.witnesses.ambiguous;
  assert.equal(args[0], args[1]);
  assert.equal(actual, 1);
  assert.notEqual(alternative, actual);
});

test("weaker return guarantee is ambiguous only when the extra return differs", () => {
  const r = inspectContract(compare.replace("result ≡ 0", "(result ≡ 0 ⊎ result ≡ x)"), "compare");
  assert.equal(r.status, "gap");
  assert.deepEqual([r.unsound, r.ambiguous], [0, 255 * 254 / 2]);
  const {args:[x,y], actual, alternative} = r.witnesses.ambiguous;
  assert.ok(0 < x && x < y);
  assert.equal(actual, 0);
  assert.equal(alternative, x);
});

test("changed body can be rejected while a different result remains allowed", () => {
  const r = inspectContract(compare.replace("if x < y { 0 }", "if x < y { 1 }"), "compare");
  const affected = 255 * 256 / 2;
  assert.equal(r.status, "gap");
  assert.deepEqual([r.unsound, r.ambiguous], [affected, 0]);
  for (const w of Object.values(r.witnesses)) {
    assert.ok(w.args[0] < w.args[1]);
    assert.equal(w.actual, 1);
  }
  assert.equal(r.witnesses.unsound.clause, "less");
  assert.equal(r.witnesses.ambiguous, undefined);
});

test("contradictory guarantees reject all returns, absent or vacuous guarantees permit all", () => {
  for (const [clauses, unsound, ambiguous] of [
    ["ensures { result ≡ 0 } ensures { result ≡ 1 }", 256, 0],
    ["", 0, 256],
    ["ensures { x < x → result ≡ x }", 0, 256],
    ["ensures { result ≡ x → x < x }", 256, 256],
  ]) {
    const r = check(identity.replace("ensures { result ≡ x }", clauses));
    assert.equal(r.status, "gap");
    assert.deepEqual([r.unsound, r.ambiguous], [unsound, ambiguous]);
  }
});

test("partial and empty domains are gaps even when admitted returns are exact", () => {
  for (const [condition, excluded] of [["x < 255", 1], ["x < 0", 256], ["x ≤ 255", 0]]) {
    const r = check(identity.replace("ensures", `requires domain { ${condition} } ensures`));
    assert.equal(r.status, excluded ? "gap" : "exact");
    assert.deepEqual([r.admitted, r.excluded, r.unsound, r.ambiguous], [256-excluded, excluded, 0, 0]);
    if (excluded) {
      assert.equal(r.witnesses.excluded.clause, "domain");
      if (excluded === 1) assert.deepEqual(r.witnesses.excluded.args, [255]);
    }
  }
});

test("counts agree with direct enumeration including boundary literals and result guards", () => {
  const source = `#[total] fn id(x: u8) -> u8
    requires { 1 ≤ x }
    ensures { result ≡ 254 → x ≡ 255 }
    ensures { x < 127 → (result ≡ 2 ⊎ result ≡ x) }
    ensures { 129 ≤ x → result ≡ x }
    { let z = if x == 127 { 128 } else { x }; if z < 32 { 0 } else { z } }`;
  let unsound = 0, ambiguous = 0;
  for (let x = 1; x <= 255; x++) {
    const actual = x < 32 ? 0 : x === 127 ? 128 : x;
    const allowed = y => (y !== 254 || x === 255) &&
      (x >= 127 || y === 2 || y === x) && (x < 129 || y === x);
    if (!allowed(actual)) unsound++;
    let count=0;
    for (let y = 0; y <= 255; y++) if (allowed(y)) count++;
    if (count>1) ambiguous++;
  }
  const r = check(source);
  assert.equal(r.status, "gap");
  assert.deepEqual([r.admitted, r.unsound, r.ambiguous], [255, unsound, ambiguous]);
});

test("four inputs plus the result have exact coverage beyond 32 bits", () => {
  const source = `#[total] fn id(a:u8, b:u8, c:u8, d:u8) -> u8
    ensures { result ≡ a ⊎ result ≡ b ⊎ result ≡ c ⊎ result ≡ d } { a }`;
  const r = check(source);
  assert.equal(r.status, "gap");
  assert.equal(r.inputs, 256 ** 4);
  assert.equal(r.pairs, 256 ** 5);
  assert.equal(r.ambiguous, r.inputs - 256);
  assert.equal(r.unsound, 0);
  assert.equal(check(source.replace(/ ⊎.*? }/, " }")).status, "exact");
});

test("unsupported selection, signature, clauses, effects and bodies fail closed", () => {
  for (const source of [
    null, "", "// " + identity, `impl T { ${identity} }`, `extern { ${identity} }`,
    identity + identity, identity + `mod m { ${identity} }`,
    identity + identity.replace("fn id", "fn r#id"), identity + " /* unfinished",
    identity.replace("fn", "pub fn"), identity.replace("fn","pub(crate) fn"),
    identity.replace("fn","unsafe fn"), identity.replace("#[total]", ""),
    "#[unconfined] " + identity, "#[other] " + identity,
    identity.replace("x: u8", "x: u16"), identity.replace("-> u8", "-> u16"),
    identity.replace("x: u8", "x:u8,y:u8,z:u8,s:u8,t:u8"),
    identity.replace("ensures", "ensures io"), identity.replace("ensures", "always"),
    identity.replace("result ≡ x", "result ≤ x"), identity.replace("{ x }", ";"),
    identity.replace("{ x }", "{ if x == x { x } else { panic() } }"),
  ]) {
    const r = check(source);
    assert.equal(r.status, "unsupported", String(source));
    assert.ok(r.reason);
  }
  assert.equal(inspectContract(identity, "missing").status, "unsupported");
});

test("a class budget failure cannot become a partial result", () => {
  const options = Array.from({length:13}, (_,i) => `result ≡ ${2*i+1}`).join(" ⊎ ");
  const r = check(`#[total] fn id(a:u8, b:u8, c:u8, d:u8) -> u8 ensures { ${options} } { a }`);
  assert.equal(r.status, "unsupported");
  assert.match(r.reason, /budget/);
  assert.equal(r.inputs, undefined);
});
