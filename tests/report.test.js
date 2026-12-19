"use strict";
// A tiny fake document for exercising our report controller in Node.
// This tests state and exports, not browser layout or download permissions.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const file=path.join(__dirname,"../Guarantee-Lab.html");
const html=fs.readFileSync(file,"utf8");
class Element {
  constructor(tag){this.tag=tag;this.value="";this.textContent="";this.children=[];this.style={};}
  append(...xs){this.children.push(...xs);}
  replaceChildren(...xs){this.children=xs;}
  remove(){}
  click(){if(this.onclick)this.onclick();}
  get valueAsNumber(){return this.value===""?NaN:Number(this.value);}
  focus(){}
}
function init(){
  const items={},downloads=[];
  for(const [,tag,id] of html.matchAll(/<([A-Za-z0-9]+)[^>]*\sid="([^"]+)"/g)){
    assert.ok(!items[id],"Duplicate id "+id);
    items[id]=new Element(tag);
  }
  const document={getElementById:id=>items[id],createElement:tag=>new Element(tag),
    createTextNode:x=>x,body:new Element("body")};
  const env=vm.createContext({document,window:{scrollTo(){}},Blob,setTimeout:()=>{},
    URL:{createObjectURL:b=>{downloads.push(b);return "test-blob";},revokeObjectURL(){}}});
  const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  assert.equal(scripts.length,2);
  assert.equal(scripts[0].trim(),fs.readFileSync(path.join(__dirname,"../engine.js"),"utf8").trim());
  for (const src of scripts) vm.runInContext(src,env);
  const press=(i=0)=>items.story.children.at(-1).children[i].click();
  return {el:items,downloads,press};
}
test("both paths resolve and split first exposes a code failure",async()=>{
  const {el,downloads,press}=init();
  assert.equal(el.ambiguous.textContent,"65,025");
  assert.equal(el.presets.value,"weak");
  press();assert.equal(el.presets.value,"fill");
  press(1);assert.equal(el.presets.value,"mismatch");
  assert.equal(el.status.textContent,"Blocked");
  assert.match(el.result.innerHTML,/Fails/);
  press();assert.equal(el.presets.value,"split");
  assert.equal(el.status.textContent,"Local pass");
  el.export.click();el.save.click();
  const report=JSON.parse(await downloads[0].text());
  assert.equal(report.source,await downloads[1].text());
  assert.equal(report.comparison.changed,32385);
  assert.equal(report.nativeProof,"not-run");
  press();press();assert.equal(el.presets.value,"group");
  press(1);assert.equal(el.presets.value,"reject");
  assert.equal(el.status.textContent,"Blocked");
  el.reset.click();press(1);assert.equal(el.presets.value,"weak_reject");
  assert.equal(el.status.textContent,"Review needed");
  press();assert.equal(el.presets.value,"reject");
});
test("all presets load, probes update, edits reject unsupported input",()=>{
  const {el}=init();
  for(const [,key] of html.matchAll(/<option value="([^"]+)"/g)){
    if(key!=="custom") el.presets.onchange({target:{value:key}});
  }
  assert.equal(el.presets.value,"max");
  el.a.value=256;el.a.oninput();
  assert.match(el.result.textContent,/whole numbers/);
  el.edit.click();assert.equal(el.export.disabled,true);assert.equal(el.cards.hidden,true);
  const original=el.editor.value;
  el.editor.value+=" unknown";el.run.click();
  assert.equal(el.sourceError.hidden,false);assert.equal(el.export.disabled,true);
  el.editor.value=original.replace(/.*ensures operand.*\n/,"");el.run.click();
  assert.equal(el.presets.value,"custom");assert.equal(el.ambiguous.textContent,"65,025");
  assert.equal(el.status.textContent,"Review needed");
  el.witness.click();assert.equal(el.a.value,0);assert.equal(el.b.value,0);
  el.edit.click();el.cancel.click();assert.equal(el.editor.hidden,true);
});
