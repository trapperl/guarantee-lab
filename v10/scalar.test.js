"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {items} = require("../v09/items");
const {compareScalar} = require("./scalar");

const signature = "#[total] pub fn pick(x:u8, y:u8) -> u8";
const one = source => {
  const {functions} = items(source);
  assert.equal(functions.length,1);
  return functions[0];
};
const pick = (body,contract="") => one(`${signature} ${contract} { ${body} }`);

test("permitted alternatives still produce the least differing return witness", () => {
  const allowsEither = "ensures choice { result ≡ x ⊎ result ≡ y }";
  const result = compareScalar(pick("x",allowsEither),pick("y",allowsEither));
  assert.deepEqual(result,{status:"changed",classes:3,
    witness:{args:[0,1],base:0,head:1,baseAllowed:true,headAllowed:true}});
});

test("replay reports each return against its own contract, even for an invalid base", () => {
  const bad = pick("x","ensures { result ≡ y }");
  const good = pick("y","ensures { result ≡ x ⊎ result ≡ y }");
  assert.deepEqual(compareScalar(bad,good).witness,
    {args:[0,1],base:0,head:1,baseAllowed:false,headAllowed:true});
  assert.deepEqual(compareScalar(good,bad).witness,
    {args:[0,1],base:1,head:0,baseAllowed:true,headAllowed:false});
});

test("literal appearing in only one body refines both directions of comparison", () => {
  const a = pick("x"), b = pick("if x == 197 && x < y { y } else { x }");
  for (const [left,right] of [[a,b],[b,a]]) {
    const result = compareScalar(left,right);
    assert.equal(result.status,"changed");
    assert.deepEqual(result.witness.args,[197,198]);
    assert.equal(result.classes,13);
  }
});

test("equivalent preconditions restrict replay, including on tied inputs", () => {
  const a = pick("x","requires { x ≤ y }");
  const b = pick("let m = if x < y { x } else { y }; m","requires { x < y ⊎ x ≡ y }");
  assert.deepEqual(compareScalar(a,b),{status:"equal",classes:3});
});

test("no comparison on empty or different domains, even after a differing return", () => {
  const empty = "requires { x < x }";
  assert.equal(compareScalar(pick("x",empty),pick("y",empty)).status,"unsupported");
  // The first class, [0,0], admits both differing returns. Later classes
  // expose the changed precondition, which invalidates the comparison.
  const later = compareScalar(pick("0"),pick("1","requires { x ≡ 0 }"));
  assert.equal(later.status,"unsupported");
  assert.equal(later.witness,undefined);
});

test("reject effects, ambiguous items, mismatched signatures and unsupported syntax on either side", () => {
  const ok = pick("x");
  for (const other of [
    one(`impl T { ${signature} { x } }`),
    one(`extern "C" { ${signature} { x } }`),
    one(`#[unconfined] ${signature} { x }`),
    one(`${signature} { x } { y }`),
    one("pub fn pick(x:u8, y:u8) -> u8 { x }"),
    one("#[total] pub fn pick(x:u16, y:u8) -> u8 { y }"),
    one("#[total] pub fn pick(y:u8, x:u8) -> u8 { y }"),
    one("#[total] pub fn other(x:u8, y:u8) -> u8 { y }"),
    pick("y","ensures io { result ≡ y }"),
    pick("x","always { x ≤ y }"),
    pick("if x == x { x } else { effect() }")
  ]) {
    for (const result of [compareScalar(ok,other),compareScalar(other,ok)]) {
      assert.equal(result.status,"unsupported",other.source);
      assert.ok(result.reason);
    }
  }
});

test("a class budget overflow produces no partial comparison", () => {
  const cond = Array.from({length:15},(_,i) => `a == ${i}`).join(" || ");
  const fn = one(`#[total] pub fn f(a:u8,b:u8,c:u8,d:u8,e:u8) -> u8 { if ${cond} { a } else { e } }`);
  const result = compareScalar(fn,fn);
  assert.equal(result.status,"unsupported");
  assert.match(result.reason,/budget/);
});
