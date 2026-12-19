"use strict";
const {createHash}=require("node:crypto");
const {items}=require("../../v09/items");

const hash=source=>createHash("sha256").update(source).digest("hex");
const sourceSha256="049b712c10f0b62c3e344e65ce1749a8f3120dc0d5a1937677412b7fa0df59d9";

function edit(source,before,after){
  if(source.split(before).length!==2) throw Error("Expected one encoder edit site");
  return source.replace(before,after);
}

// Inputs are valid UTF-8 (&str). Include every C0 byte and boundaries between
// 1-, 2-, 3- and 4-byte encodings. Keep each encoded document on one line.
function generate(render){
  if(typeof render!=="string"||hash(render)!==sourceSha256) throw Error("Unexpected render.rt digest");
  const {functions,warnings}=items(render);
  function extract(name){
    const found=functions.filter(fn=>fn.name===name);
    if(warnings.length||found.length!==1||found[0].uncertain||!found[0].body||found[0].context!=="free")
      throw Error("Ambiguous encoder function "+name);
    return found[0].source;
  }
  const original=extract("json_build_error")+"\n\n"+extract("json_string");
  const fallback="_ => text.push(character),";
  const controls=String.raw`'\u{0000}'..='\u{001f}'`;
  const fields=String.raw`\"version\":1,\"error_count\":1`;
  const inputs=[
    "", "build failed", 'say "hello"', "end\\", "one\ntwo\r\n", "col\t1", "a\0b",
    "\b\f\u000b", "/", "src/lib.rt", "café 雪", "e\u0301", "🚀𝄞",
    String.fromCharCode(...Array.from({length:32},(_,i)=>i)),
    "\x7f\u0080\u07ff\u0800\uD7FF\uE000\uFFFF\u{10000}\u{10FFFF}",
    'α/🦀 "\\\n\0\b\f'
  ];
  const variants=[
    ["original",original],
    ["solidus",edit(original,fallback,String.raw`'/' => text.push_str("\\/"),`+"\n            "+fallback)],
    ["short",edit(original,controls,String.raw`'\u{0008}' => text.push_str("\\b"),
            '\u{000c}' => text.push_str("\\f"),
            `+controls)],
    ["reorder",edit(original,fields,String.raw`\"error_count\":1,\"version\":1`)],
    ["drop",edit(original,fallback,"'/' => (),\n            "+fallback)]
  ].map(([id,source])=>({id,sha256:hash(source),source}));
  return {sourceSha256,inputs,variants};
}

module.exports={generate};
