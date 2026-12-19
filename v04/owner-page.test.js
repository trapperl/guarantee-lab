"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const {page} = require("./owner-page.js");
const {prepare} = require("./gate.js");
const bundle = require("../v03/trial/review.json");
const example = require("./trial/simulated-owner.json");
const html = page(bundle);
const payload = html.match(/<script type="application\/json" id="data">(.+?)<\/script>/)[1];
const data = JSON.parse(payload);
const {session} = prepare(bundle);

test("the owner form contains neutral paths and no preferred answer, brief or agent output", () => {
  assert.equal(data.fn,"fulfill");
  assert.ok(!html.includes(bundle.intent.trim()));
  for (const field of ["expected","assumptions","selected","reviewId","probes","candidates","labels","requirements"]) {
    assert.ok(!Object.hasOwn(data,field));
    assert.ok(!payload.includes('"'+field+'":'));
  }
  assert.deepEqual(data.start,session.start());
  assert.deepEqual(data.root.args,[3,2]);
  assert.doesNotMatch(html,/<script[^>]+src=|<link |fetch\(|XMLHttpRequest/);
});

test("the form and host interview agree on all possible replies to every reachable question", () => {
  let visited=0;
  function visit(node,record) {
    const {next,...question} = node;
    assert.deepEqual(session.next(record),{status:"question",question});
    visited++;
    for (let i=-1;i<=255;i++) {
      const expected=i===-1 ? null : i;
      const answer={id:node.id,args:node.args,expected};
      const follow={...record,answers:[...record.answers,answer]};
      if (next[expected]) visit(next[expected],follow);
      else assert.notEqual(session.next(follow).status,"question");
    }
  }
  visit(data.root,data.start);
  assert.ok(visited>1);
});

// Test our generated form controller offline. The stub captures the exact JSON
// blob without starting a browser or downloading files.
function controller() {
  let download;
  class Element {
    constructor(){this.children=[];this.value="";this.classList={toggle(){}};}
    append(...items){this.children.push(...items);}
    replaceChildren(){this.children=[];}
    setAttribute(){}
    focus(){}
    addEventListener(k,handler){this["on"+k]=handler;}
    click(){this.onclick?.();}
  }
  const fields={};
  for (const [,id] of html.matchAll(/ id="([^"]+)"/g)) fields[id]=new Element();
  fields.data.textContent=payload;
  const context={document:{getElementById:id=>fields[id],createElement:()=>new Element()},Blob,
    setTimeout(){},URL:{createObjectURL(blob){download=blob;return "blob:test";}}};
  vm.runInNewContext(html.match(/<script>\n([\s\S]+?)<\/script>/)[1],context,{timeout:3000});
  return {fields,enter(value){fields.answer.value=value;fields.form.onsubmit({preventDefault(){}});},
    async save(){fields.download.click();return JSON.parse(await download.text());}};
}

test("no default, pause, resume, edit with history reset and exact JSON handoff", async () => {
  const {fields,enter,save}=controller();
  enter("256");
  assert.match(fields.message.textContent,/255/);
  fields.unsure.click();
  assert.ok(fields.question.hidden);
  assert.deepEqual(await save(),session.start());
  fields.resume.click();
  enter("0");enter("2");
  fields.history.children[0].children[1].click();
  assert.deepEqual(await save(),session.start());
  enter("0");enter("2");enter("0");
  assert.ok(fields.question.hidden);
  assert.deepEqual(await save(),example);
});

test("exclusion and alternate answers survive handoff without forced agreement",async()=>{
  const {fields,save}=controller();
  fields.exclude.click();
  assert.equal((await save()).answers[0].expected,null);
  const other=controller();
  other.enter("2");other.enter("1");
  assert.equal(session.next(await other.save()).status,"needs-revision");
});
