"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {probe, checkCase} = require("./scalars");

function scalar(params, returnType, post, pre = []) {
  const clauses = (kind, list) => list.map((text,i) => ({kind, name:kind+"#"+(i+1), line:i+2, text}));
  return {
    name:"sample", signature:`pub fn sample(${params}) -> ${returnType}`, returnType,
    clauses:[...clauses("requires", pre), ...clauses("ensures", post)]
  };
}

test("a nested implication leaves the first out-of-range coordinate unconstrained", () => {
  const fn = scalar("x:u32, y:u32, z:u32,", "usize", [
    "result < 4096", "x < 16 → y < 8 → z < 32 → result ≡ (z * 16 + x) * 8 + y"
  ]);
  Object.defineProperty(fn, "body", {get() { throw Error("body was read"); }});
  const found = probe(fn);
  assert.deepEqual(found, probe(fn));
  assert.equal(found.status, "witness");
  assert.deepEqual(found.parameters, ["x","y","z"]);
  assert.deepEqual(found.args, [16,0,0]);
  assert.deepEqual(found.allowed, [0,1]);
  assert.equal(found.exhaustive, false);
  assert.deepEqual(checkCase(fn, found.args, [1440,0,4096]), {
    status:"included", args:[16,0,0], results:[
      {value:1440, allowed:true, failed:[]},
      {value:0, allowed:true, failed:[]},
      {value:4096, allowed:false, failed:["ensures#1"]}
    ]
  });
});

test("requires filter the whole byte pair domain before exhaustive output search", () => {
  const fn = scalar("a:u8, b:u8", "u8", ["result ≡ 0xC0 + 8 * a + b"], ["a < 8 × b < 8"]);
  const found = probe(fn);
  assert.equal(found.status, "unique");
  assert.equal(found.inputsChecked, 65536);
  assert.equal(found.checked, 64*256);
  assert.equal(found.exhaustive, true);
});

test("one-way boolean classification, typed boolean parameters and precedence", () => {
  const fn = scalar("x:u8, flag:bool", "bool", [
    "result ≡ true → x ≡ 9 ⊎ x ≡ 32 × flag ≡ true"
  ]);
  const found = probe(fn);
  assert.deepEqual(found.args,[9,false]);
  assert.deepEqual(found.allowed,[false,true]);
  assert.equal(checkCase(fn,[32,false],[true]).results[0].allowed,false);
  assert.equal(checkCase(fn,[32,true],[true]).results[0].allowed,true);
});

test("preconditions and unrelated postconditions are all enforced on the same input", () => {
  const fn = scalar("x:u8", "u8", ["x < 4", "result ≤ x", "result ≡ 0"], ["x < 2","x ≡ 1"]);
  assert.equal(probe(fn).status,"unique");
  assert.deepEqual(checkCase(fn,[5],[1]), {status:"excluded",args:[5],excludedBy:["requires#1","requires#2"]});
  assert.deepEqual(checkCase(fn,[1],[2,0]), {status:"included",args:[1],results:[
    {value:2, allowed:false, failed:["ensures#2","ensures#3"]},
    {value:0, allowed:true, failed:[]}
  ]});
  const distinctInputs = scalar("flag:bool","bool",["result ≡ flag"]);
  assert.equal(probe(distinctInputs).status,"unique");
});

test("empty input domain, impossible return, and a witness at the last byte differ", () => {
  const fn = scalar("a:u8","u8",["result ≡ a + 1"]);
  const contradiction = probe(fn);
  assert.equal(contradiction.status,"contradiction");
  assert.deepEqual(contradiction.args,[255]);
  assert.equal(checkCase(fn,[255],[0]).results[0].allowed,false);
  assert.equal(probe(scalar("a:u8","u8",["result ≡ 3"],["a < 0"])).status,"empty");
  assert.deepEqual(probe(scalar("","u8",["result ≡ 0 ⊎ result ≡ 255"])).allowed,[0,255]);
  const mixed = scalar("x:bool","bool",["x ≡ true"]);
  assert.deepEqual(probe(mixed).args,[true]);
  assert.equal(probe(mixed).status,"witness");
});

test("mathematical naturals never wrap or round, including wide JSON values", () => {
  const high = "18446744073709551615";
  const prev = "18446744073709551614";
  const fn = scalar("n:u64","u64",[
    "result ≤ n × n ≤ result + 1", "n * n + 1 < (n + 1) * (n + 1)"
  ], ["n ≡ 0xffffffffffffffff"]);
  const found = probe(fn);
  assert.deepEqual(found.args,[high]);
  assert.deepEqual(found.allowed,[high,prev]);
  assert.deepEqual(JSON.parse(JSON.stringify(found)), found);
  assert.deepEqual(checkCase(fn,[high],[prev,high,"0"]).results.map(r => r.allowed),[true,true,false]);
  assert.equal(checkCase(scalar("","u8",["result ≡ 3 ∸ 7"]),[],[0]).results[0].allowed,true);
});

test("wide outputs include both computed bounds, not only literals", () => {
  const fn = scalar("x:u16","u32",["result ≡ 17 * x + 5 ⊎ result ≡ 33 * x + 6"], ["x ≡ 1000"]);
  assert.deepEqual(probe(fn).allowed,[17005,33006]);
});

test("bounded misses never certify uniqueness, emptiness or impossibility", () => {
  for (const fn of [
    scalar("n:u32","u32",["result ≡ n"]),
    scalar("n:usize","u8",["result ≡ 0"],["n < 0"]),
    scalar("","u64",["result < 0"]),
    scalar("n:u16","u16",["result ≡ n"])
  ]) {
    const found = probe(fn);
    assert.equal(found.status,"unknown");
    assert.equal(found.exhaustive,false);
    assert.ok(found.checked <= 131072 && found.inputsChecked <= 65536);
  }
});

test("unsupported or ambiguous text anywhere prevents a witness", () => {
  const good = scalar("x:u8","u8",["result < 2"]);
  for (const fn of [
    ...["⊥ → f x ≡ 1","result ≡ true","x ≡ 0 // text","x ≡ 1 garbage", "result", "x < x < 2",
        "result ≡ 1 __proto__", "result ≡ 1 / 0", "(".repeat(40)+"⊤"+")".repeat(40)]
      .map(text => scalar("x:u8","u8",["result < 2",text])),
    scalar("x:u8","u8",["⊤"],["result ≡ 0"]),
    scalar("x:u8, x:u8","u8",["⊤"]),
    scalar("x:&u8","u8",["⊤"]),
    scalar("x:u8","i32",["⊤"]),
    scalar("x:u8","u8",[]),
    {...good, uncertain:true},
    ...[{kind:"ensures*"},{kind:"requires*"},{kind:"ensures",name:"io"},{kind:"other"}]
      .map(c => ({...good, clauses:[...good.clauses,{...c,text:"⊤"}]}))
  ]) {
    const found = probe(fn);
    assert.equal(found.status,"unknown",JSON.stringify(fn));
    assert.ok(found.reason);
    assert.equal(found.checked,0);
    assert.equal(checkCase(fn,[0],[0]).status,"unknown");
  }
});

test("explicit cases require well-typed values, exact arity and one to eight outputs", () => {
  const fn = scalar("n:u8, b:bool", "u64", ["result ≡ n"]);
  for (const [args, results] of [
    [[],[0]], [[-1,false],[0]], [[256,true],[0]], [[3,1],[0]], [[3,false],[]],
    [[3,false],Array(9).fill(0)], [[3,false],[Number.MAX_SAFE_INTEGER+1]],
    [[3,false],["18446744073709551616"]], [[3,false],["1e3"]], [[3,false],[false]]
  ]) {
    const answer = checkCase(fn,args,results);
    assert.equal(answer.status,"unknown");
    assert.ok(answer.reason);
  }
  assert.deepEqual(checkCase(fn,["3",false],["3"]).results,[{value:3,allowed:true,failed:[]}]);
  const size = scalar("","usize",["result ≡ result"]);
  assert.equal(checkCase(size,[],[2**32]).status,"unknown");
});
