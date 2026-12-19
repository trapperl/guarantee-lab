"use strict";
// Create tests from bounded data. Inputs never become source tokens.
const fs=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
const variants=["base","upstream21","upstream22","repair","shared","rules","usage"];
const features={literals:"splice/eager.rt",comments:"rs_text.rt"};
const hash=buf=>createHash("sha256").update(buf).digest("hex");

function quote(s) {
  if(typeof s!=="string"||s.length>1024||/[\ud800-\udfff]/u.test(s)) throw Error("Invalid test string");
  return '"'+Array.from(s,c=>c==='"'?'\\"':c==='\\'?'\\\\':
    c>=" "&&c<="~"?c:"\\u{"+c.codePointAt(0).toString(16)+"}").join("")+'"';
}
function assertion(feature,input,expected) {
  if(feature==="comments") {
    if(expected!==null&&(!Number.isSafeInteger(expected)||expected<0||expected>=Buffer.byteLength(input)))
      throw Error("Invalid byte offset");
    return "    assert!(find_forbidden_in_rs("+quote(input)+") == "+
      (expected===null?"None":"Some("+expected+")")+");";
  }
  const call="j.add_literal(Input::source("+quote(input)+"))";
  return "    let mut j = Joining { text: String::new(), pending: Vec::new(), is_in_concat: true };\n"+
    (expected===null?"    assert!(matches!("+call+", Err(Error::CannotConcatenate)));":
      "    assert!("+call+".is_ok());\n    assert!(j.text == "+quote(expected)+");");
}

function render(root,variant,table) {
  if(!variants.includes(variant)) throw Error("Unknown trial tree");
  const names=[];
  for(const [feature,file] of Object.entries(features)){
    const rows=table[feature];
    if(!rows.length||rows.length>128) throw Error("Invalid case count");
    const src=path.join(root,"src",file);
    let source=fs.readFileSync(src,"utf8");
    if(variant==="shared"||variant==="rules"||variant==="usage"){
      const {find,replace}=table.mutations[variant][feature];
      if(!find||find===replace||source.split(find).length!==2) throw Error("Ambiguous substitution");
      source=source.replace(find,()=>replace);
    }
    console.log("SOURCE",variant,feature,hash(source));
    for(const [i,row] of rows.entries()){
      const expected=Object.hasOwn(row,variant)?row[variant]:row.repair;
      const name="gl_"+feature+"_"+i;
      names.push(name);
      source+="\n#[test]\nfn "+name+"() {\n"+assertion(feature,row.input,expected)+"\n}\n";
    }
    if(feature==="literals"){
      names.push("gl_string_context");
      source+='\n#[test]\nfn gl_string_context() {\n    assert!(text_of("007f32", false).is_none());\n}\n';
    }
    fs.writeFileSync(src,source);
  }
  return names;
}
if(require.main===module) {
  const table=require("./table.json");
  const names=render(process.argv[2],process.argv[3],table);
  console.log("CASES",hash(JSON.stringify(table)),names.length);
}
module.exports={quote,assertion,render,variants};
