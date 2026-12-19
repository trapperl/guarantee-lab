"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {parse} = require("./parse");
const {generate} = require("./rules");

const compile = text => parse(generate(text));

test("reorder accepts the prose header and labels distinct, exact guards", () => {
  const p = compile(`The reorder function takes stock and threshold.
When stock is at most threshold, return 1.
Otherwise, return 0.`);
  assert.equal(p.fn, "reorder");
  assert.deepEqual(p.params, ["stock", "threshold"]);
  assert.deepEqual(p.post.map(c => c.label), ["rule_2", "rule_3"]);
  for (let a=0; a<256; ++a) for (let b=0; b<256; ++b) {
    const args = [a,b], expected = Number(a <= b);
    assert.equal(p.run(args), expected);
    assert.equal(p.post[0].active(args), a <= b);
    assert.equal(p.post[1].active(args), a > b);
    assert.ok(p.post.every(c => c.test(args, expected)));
    assert.ok(!p.post.every(c => c.test(args, 1-expected)));
  }
});

test("and binds first, Otherwise complements every guard, and results can be inputs", () => {
  const p = compile(`Function choose(a, b, c).
When a is equal to 0 or a is less than b and c is equal to 1, return b.
When a is greater than b and c is not equal to 1, return a.
Otherwise, return c.`);
  for (const a of [0,1,2,255]) for (const b of [0,1,2,255]) for (const c of [0,1,2,255]) {
    const args = [a,b,c];
    const i = a === 0 || (a < b && c === 1) ? 0 : a > b && c !== 1 ? 1 : 2;
    assert.equal(p.run(args), [b,a,c][i]);
    assert.deepEqual(p.post.map(r => r.active(args)), [0,1,2].map(j => i === j));
  }
});

test("scope is conjoined, and complete rules need no Otherwise", () => {
  const p = compile(`Function pick(x,y).

Require x is at least 1 and x is at most y.
Require y is below 255.
When y is above x, return 0.
When x is equal to y, return x.`.replaceAll("\n","\r\n"));
  assert.deepEqual(p.pre.map(c => c.label), ["scope_3","scope_4"]);
  assert.deepEqual(p.post.map(c => c.label), ["rule_5","rule_6"]);
  for (const args of [[0,1],[4,2],[5,255],[1,1],[2,254]]) {
    const [x,y] = args;
    assert.equal(p.pre.every(c => c.test(args)), 1 <= x && x <= y && y < 255);
    if (p.pre.every(c => c.test(args))) assert.equal(p.run(args), x === y ? x : 0);
  }
  const q = compile("Function f(x).\nRequire x is above 12.\nWhen x is above 12, return 42.");
  assert.equal(q.run([13]), 42);
  assert.equal(q.post[0].active([12]), false);
});

test("one to five inputs and unconditional returns", () => {
  assert.equal(compile("Function f(x).\nReturn 255.").run([0]), 255);
  assert.equal(compile("Function pick(a,b,c,d,e).\nReturn e.").run([1,2,3,4,5]), 5);
});

test("a missing case asks about the exact uncovered input", () => {
  assert.throws(() => generate(`Function status(x).
Require x is at least 3.
When x is below 137, return 1.
When x is above 137, return 2.`), /line 4: Gap.*What should status return for x=137\?/);
});

test("overlap is rejected even with identical results, but only inside the scope", () => {
  const rules = `When a is at most b, return 0.
When a is at least b, return 0.`;
  assert.throws(() => generate("Function f(a,b).\n" + rules), /line 3: Overlap with line 2 at a=0, b=0/);
  assert.equal(compile("Function f(a,b).\nRequire a is not equal to b.\n" + rules).run([2,1]), 0);
});

test("empty scope and dead conditional or fallback identify the English line", () => {
  for (const [body, error] of [
    ["Require x is below 10.\nRequire x is above 9.\nReturn x.", /line 3: Empty scope.*x=\d+/],
    ["Require x is below 10.\nWhen x is above 9, return 1.\nOtherwise, return 2.", /line 3: Dead rule.*x=\d+/],
    ["When x is at least 0, return 1.\nOtherwise, return 2.", /line 3: Dead rule.*x=\d+/]
  ]) assert.throws(() => generate("Function f(x).\n" + body), error);
});

test("malformed requirements fail closed at their source line", () => {
  for (const [text, line] of [
    ["",1], ["Function f().\nReturn 0.",1], ["Function f(x,x).\nReturn 0.",1],
    ["Function f(a,b,c,d,e,g).\nReturn a.",1], ["\nFunction f(result).\nReturn 1.",2],
    ["Function f(x).",1], ["Function f(x).\nReturn 256.",2],
    ["Function f(x).\nWhen x is below 01, return x.",2],
    ["Function f(x).\nWhen x is below z, return 0.",2],
    ["Function f(x).\nWhen x is near 4, return x.",2],
    ["Function f(x).\nWhen x is below 1 and, return 0.",2],
    ["Function f(x).\nWhen x is below 1, return 0.\nReturn 1.",3],
    ["Function f(x).\nOtherwise, return x.",2],
    ["Function f(x).\nReturn 0.\nReturn 1.",3],
    ["Function f(x).\nWhen x is below 0, return x.\nRequire x is below 2.",3],
    ["Function f(x).\nReturn 0. // trailing text",2]
  ]) assert.throws(() => generate(text), error => error.line === line, text);
});
