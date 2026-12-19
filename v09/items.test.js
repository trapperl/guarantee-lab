"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {items} = require("./items.js");

test("multiline item spans and clause lines preserve CRLF source", () => {
  const src = [
    "mod ledger {",
    "  #[cfg(any(test, feature = \"fn\"))]",
    "  #[ /*also*/ total ]",
    "  pub(in crate::ledger)",
    "  const fn adjust(",
    "    x: u8,",
    "  ) -> u8",
    "  requires valid { x < 8 }",
    "  ensures {",
    "    result ≡ x",
    "  }",
    "  { if x == 0 { 0 } else { x } }",
    "}"
  ].join("\r\n");
  const {functions:[f], warnings} = items(src);
  assert.deepEqual(warnings, []);
  assert.equal(f.name, "adjust");
  assert.deepEqual([f.startLine, f.line, f.endLine], [2,5,12]);
  assert.equal(f.source, src.slice(src.indexOf("#"), src.lastIndexOf("\r\n")));
  assert.equal(f.signature, src.slice(src.indexOf("pub"), src.indexOf("  requires")).trim());
  assert.equal(f.returnType, "u8");
  assert.equal(f.public, true);
  assert.equal(f.visibility, "pub(in crate::ledger)");
  assert.equal(f.total, true);
  assert.equal(f.method, false);
  assert.equal(f.uncertain, false);
  assert.deepEqual(f.clauses, [
    {kind:"requires", name:"valid", line:8, text:"x < 8"},
    {kind:"ensures", name:"ensures#1", line:9, text:"result ≡ x"}
  ]);
  assert.equal(f.body, "{ if x == 0 { 0 } else { x } }");
});

test("nested modules, methods, declarations and function pointers are distinct", () => {
  const {functions, warnings} = items(`
    #![total]
    mod api {
      pub trait Next {
        fn next(&self) -> u8 ensures { result < 8 };
        fn noop(&self) {}
      }
      impl<T: Fn(u8) -> u8> Next for Buffer<T> {
        fn next(&self) -> u8 { (self.cb)(0) }
      }
      mod deep { impl Buffer<u8> { pub(crate) fn new() -> Self { Self {} } } }
      extern "C" { pub safe fn check(x: u8); }
    }
    type Callback = fn(u8) -> u8;
    unsafe extern "C" fn hook(f: Callback) -> fn(u8) -> u8 { f }
    fn empty() -> () {}
  `);
  assert.deepEqual(warnings, []);
  assert.deepEqual(functions.map(f=>[f.name,f.context,f.traitPublic,f.method]), [
    ["next","trait",true,true],["noop","trait",true,true],
    ["next","impl",false,true],["new","impl",false,true],
    ["check","extern",false,false],["hook","free",false,false],["empty","free",false,false]
  ]);
  assert.equal(functions[0].body, "");
  assert.equal(functions[0].clauses[0].text, "result < 8");
  assert.equal(functions[1].body, "{}");
  assert.equal(functions[1].returnType, "");
  assert.equal(functions[3].visibility, "pub(crate)");
  assert.equal(functions[4].source, "pub safe fn check(x: u8);");
  assert.equal(functions[5].returnType, "fn(u8) -> u8");
  assert.equal(functions[6].returnType, "()");
  assert.ok(functions.every(f=>!f.total));
});

test("nested generics, const braces, lifetimes and where bounds stay in the header", () => {
  const {functions:[f], warnings} = items(`
    pub fn compute<'a, F: Fn(i32) -> i32, const N: usize = {2 + 1}>(
      f: &'a F, bs: [u8; N],
    ) -> Result<Vec<[u8; N]>, Error>
    where F: for<'b> Fn(&'b str) -> Option<usize>,
    requires { length bs ≡ N }
    ensures got { result ≡ thing {N} bs }
    { work(bs) }
  `);
  assert.deepEqual(warnings, []);
  assert.equal(f.returnType, "Result<Vec<[u8; N]>, Error>");
  assert.ok(f.signature.endsWith("Option<usize>,"));
  assert.equal(f.clauses[1].text, "result ≡ thing {N} bs");
  assert.equal(f.body, "{ work(bs) }");
});

test("extended clauses stay separate from ordinary input and return promises", () => {
  const {functions:[f], warnings} = items(`
    pub async fn call(n: u8) -> u8
      ghost budget: { ℕ }
      requires* region { owned n }
      requires io { io.old ≡ [] }
      panics_only_if { n ≡ 0 }
      total_if { n < 128 }
      ensures* { safe n }
      ensures io { io.new ≡ [] }
      always io { allowed io.log }
      canceled { cleaned n }
      spec rows { row n }
      for "abi" { foo n }
      ensures small { result < 20 }
    { 1 }
  `);
  assert.deepEqual(warnings, []);
  assert.deepEqual(f.clauses.map(c=>c.kind), ["ghost","requires*","requires","panics_only_if",
    "total_if","ensures*","ensures","always","canceled","spec","for","ensures"]);
  assert.equal(f.clauses[0].name,"budget");
  assert.equal(f.clauses[2].name,"io");
  assert.equal(f.clauses[9].name,"rows");
  assert.equal(f.clauses.at(-1).name,"small");
  assert.equal(f.body,"{ 1 }");
});

test("Rattle and AnTT comments, escaped names, raw and byte literals cannot add items", () => {
  const {functions, warnings} = items(String.raw`
    // pub fn hidden() { }
    /* pub fn hidden() { /* deep */ } */
    const S: &str = r##"pub fn fake() { "} fn fake2() }"##;
    const T: &str = "quoted \" fn fake3() }";
    ghost { from Module use «}» };
    pub fn a<'a>(v: &'a str) -> i8
      ensures visible {
        {- } fn bogus() { {- nested -} -}
        «}» ≡ «}» -- }
        × result ≡ 1
      }
    {
      let a = b'}';
      let b = '\u{7d}';
      let c = br#" } " "#;
      let d = "}";
      let e = |x| ensures { result ≡ x } { x };
      fn local() {}
      1
    }
    fn negative(x: i8) -> i8 {-x}
  `);
  assert.deepEqual(functions.map(f=>f.name), ["a","negative"]);
  assert.equal(functions[0].clauses.length, 1);
  assert.ok(functions[0].clauses[0].text.endsWith("× result ≡ 1"));
  assert.equal(functions[1].body, "{-x}");
  assert.deepEqual(warnings.map(w=>w.line), [4,5]);
  assert.ok(warnings.every(w=>/literal/.test(w.message)));
  assert.ok(functions.every(f=>!f.uncertain));
});

test("macro definitions and calls carry coverage notes, never invented items", () => {
  const {functions,warnings} = items(`
    macro_rules! make { () => { pub fn generated() {} }; }
    other::call! { fn input() {} }
    make!();
    fn real() { another! {fn inside() {}} }
  `);
  assert.deepEqual(functions.map(f=>f.name), ["real"]);
  assert.deepEqual(warnings.map(w=>w.line), [2,3,4]);
  assert.ok(warnings.every(w=>/macro/.test(w.message)));
});

test("malformed or ambiguous boundaries produce warnings and preserve later complete items", () => {
  const {functions,warnings} = items([
    "fn bad() -> u8 requires missing ;",
    "fn odd() -> u8 mystery { x } { 1 }",
    "fn blank() ensures {} {}",
    "fn ok() { 1 }",
    "fn broken() { /* unclosed"
  ].join("\n"));
  assert.deepEqual(functions.map(f=>[f.name,f.uncertain]), [
    ["odd",true], ["blank",true], ["ok",false]
  ]);
  for (const line of [1,2,3,5]) assert.ok(warnings.some(w=>w.line === line));
  for (const bad of ['fn f() { "x', 'fn f() { r#"x"', 'fn nope(', 'fn f() { ) }']) {
    assert.ok(items(bad).warnings.length > 0);
  }
});

test("deeply nested scopes and blocks do not exhaust the call stack", () => {
  const n = 10000;
  const src = "mod a {".repeat(n) + "fn f()" + "{".repeat(n) + "}".repeat(n*2);
  const {functions,warnings} = items(src);
  assert.deepEqual(warnings,[]);
  assert.equal(functions[0].body.length,2*n);
});
