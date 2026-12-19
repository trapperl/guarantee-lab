"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {parse} = require("./parse.js");

const head = "#[total] pub fn pick(x: u8, y: u8) -> u8";
const source = (body, contract = "") => `${head}\n${contract}\n{ ${body} }`;

test("parse metadata, comments, all literal sites and input-only guards", () => {
  const p = parse([
    "// ignore result ≡ 253", head,
    "requires { x ≤ 251 × (y < 9 ⊎ 42 ≡ x) }",
    "ensures low { ((x < y × y ≤ 20) → x ≡ result) }",
    "ensures { y ≤ x → result ≡ 2 } // 46",
    "{ let n = 21; if x < y && y < n { x } else { 2 } }"
  ].join("\r\n"));
  assert.equal(p.fn, "pick");
  assert.deepEqual(p.params, ["x", "y"]);
  assert.deepEqual(p.constants, [2,9,20,21,42,251]);
  assert.deepEqual([...p.pre,...p.post].map(c => [c.label,c.line]),
    [["requires#1",3],["low",4],["ensures#2",5]]);
  assert.equal(p.pre[0].test([42,10]), true);
  assert.equal(p.pre[0].test([252,8]), false);
  assert.equal(p.post[0].active([4,20]), true);
  assert.equal(p.post[0].test([4,20],5), false);
  assert.equal(p.post[0].active([4,21]), false);
  assert.equal(p.post[0].test([4,21],5), true);
  assert.equal(p.post[1].test([4,4],2), true);
});

test("precedence, right-associative implications and result-dependent guards", () => {
  const {post} = parse(source("x", [
    "ensures { x < y ⊎ x ≡ y × x < 6 → result ≡ x }",
    "ensures { x < y → y < 6 → result ≡ 255 }",
    "ensures { (result ≡ y ⊎ x < y) → result ≡ 1 }",
    "ensures { (x < y → result ≡ x) × (y ≤ x → y ≡ result) }"
  ].join("\n")));
  assert.equal(post[0].active([7,8]), true);
  assert.equal(post[0].active([7,7]), false);
  assert.equal(post[1].test([8,4],2), true);
  assert.equal(post[1].test([1,4],2), false);
  assert.equal(post[2].active, undefined);
  assert.equal(post[2].test([8,4],4), false);
  assert.equal(post[2].test([8,4],3), true);
  assert.equal(post[3].active, undefined);
  assert.equal(post[3].test([8,4],4), true);
  assert.equal(post[3].test([8,4],8), false);
});

test("let initializers trace each chosen branch and only the final return", () => {
  const p = parse([
    head, "{",
    "  let a = if x >= y {",
    "    let b = x; if b == 5 { 4 } else { b }",
    "  } else { let b = y; b };",
    "  if a != 0 && (a < 3 || a > 7) {",
    "    a",
    "  } else if x <= y { 9 } else { 8 }",
    "}"
  ].join("\n"));
  const trace = [];
  assert.equal(p.run([5,4], trace), 8);
  assert.deepEqual(trace, [
    {kind:"branch",line:3,taken:true},
    {kind:"branch",line:4,taken:true},
    {kind:"branch",line:6,taken:false},
    {kind:"branch",line:8,taken:false},
    {kind:"return",line:8,value:8}
  ]);
  assert.equal(p.run(Uint8Array.of(1,8), trace), 8);
  assert.deepEqual(trace.slice(5), [
    {kind:"branch",line:3,taken:false},
    {kind:"branch",line:6,taken:true},
    {kind:"return",line:7,value:8}
  ]);
  assert.equal(p.run([0,0]), 9);
  assert.equal(p.run([7,7]), 9);
});

test("body precedence agrees with an independent expression for all input pairs", () => {
  const p = parse(source("if x > 200 || y == 8 && x != 0 { x } else { y }"));
  for (let x=0; x<256; x++) for (let y=0; y<256; y++) {
    assert.equal(p.run([x,y]), x>200 || y===8 && x!==0 ? x : y);
  }
});

test("one to five parameters, no required postcondition, checked runtime arguments", () => {
  const one = parse("#[total] pub fn identity(x:u8) -> u8 { x }");
  assert.deepEqual(one.post, []);
  assert.deepEqual(one.constants, []);
  assert.equal(one.run([255]), 255);
  const five = parse("#[total] pub fn last(a:u8,b:u8,c:u8,d:u8,e:u8) -> u8 { e }");
  assert.equal(five.run([1,2,3,4,5]), 5);
  for (const args of [[], [1,2], [undefined], ["1"], [-1], [1.5], [256], [NaN], null]) {
    assert.throws(() => one.run(args), /u8/);
  }
  assert.throws(() => one.run([1], {}), /trace/);
});

test("reject malformed signatures, extra text and broken contracts with source lines", () => {
  for (const invalid of [
    "", head.slice(9), head.replace("pub ", ""), head.replace("x: u8, y: u8", ""),
    head.replace("y:", "x:"), head.replace("y:", "result:"), head.replace("x:", "mut x:"),
    head.replace("x:", "X:"), head.replace("u8", "u16"), head.replace("-> u8", "-> bool"),
    head.replace("y: u8", "y:u8,a:u8,b:u8,c:u8,d:u8")
  ]) assert.throws(() => parse(invalid+" { 1 }"), /^SyntaxError: Line 1:/);
  for (const invalid of [
    "requires { result ≡ x }", "ensures { result < x }", "ensures { y ≤ result }",
    "ensures { result ≡ result }", "ensures { result ≡ 256 }", "ensures { result ≡ -1 }",
    "ensures { result ≡ 01 }", "ensures { x == y }", "ensures { x < y && result ≡ x }",
    "ensures { (x ≤ y }", "ensures { y < x) }", "ensures { x < y → }", "requires { }",
    "ensures a { x < y } ensures a { y < x }", "requires a { x < y } ensures a { y < x }",
    "ensures { y < x } requires { x ≤ y }", "ensures { z ≡ x }", "ensures { x ≡ y ≡ x }"
  ]) assert.throws(() => parse(source("x",invalid)), {name:"SyntaxError",line:2});
  assert.throws(() => parse(source("x")+"\n"+source("y")), /Line 4: Unexpected trailing/);
});

test("reject unsupported code even when unreachable", () => {
  for (const body of [
    "", "result", "x + 1", "x - y", "x * y", "x / y", "call(x)", "return x", "x = 3",
    "x; y", "x y", "x.unknown", "x /* skip */", "let x = 0; x", "let n = n; n",
    "let n = x; let n = y; n", "let n = x; if n < y { let n = y; n } else { x }",
    "let n = if x < y { let b = 1; b } else { 2 }; b", "let n = x n",
    "if x < y { x }", "if x ≤ y { x } else { y }", "if (x < y { x } else { y }",
    "if x == x { x } else { bad(x) }", "if x != y { 1234 } else { 0 }"
  ]) assert.throws(() => parse(source(body)), {name:"SyntaxError",line:3});
});

test("resource limits fail at parse time", () => {
  assert.throws(() => parse(" ".repeat(16385)), /16,384/);
  assert.throws(() => parse("x ".repeat(4097)), /tokens/);
  assert.throws(() => parse(source("x","ensures { x ≡ x } ".repeat(65))), /clauses/);
  assert.throws(() => parse(source("x","ensures { "+"(".repeat(33)+"x < y"+")".repeat(33)+" }")), /nest/);
  assert.throws(() => parse(source("if x < y { x } else ".repeat(33)+"{ y }")), /nest/);
});
