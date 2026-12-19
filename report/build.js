"use strict";
const fs=require("node:fs"), path=require("node:path");
const read=(p)=>fs.readFileSync(path.resolve(__dirname,p),"utf8");
const cases={};
for(const p of fs.readdirSync(path.resolve(__dirname,"../examples")).sort()){
  if(p.endsWith(".rt")) cases[p.slice(0,-3)]=read("../examples/"+p);
}
cases.mismatch=cases.split.replace("else { available }","else { 0 }");
const report=read("./template.html")
 .replace("/* CORE */",()=>read("../engine.js"))
 .replace("/* EXAMPLES */",()=>JSON.stringify(cases).replaceAll("<","\\u003c"));
fs.writeFileSync(path.resolve(__dirname,"../Guarantee-Lab.html"),report);
