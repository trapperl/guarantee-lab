"use strict";
const {compile}=require("../compare.js");
const {id}=require("../v05/protocol.js");
const {check,shape,digest}=require("./changes.js");

// The operator stores the ledger and exact inputs separately from proposals.
// A suite can grow only by replaying its original prefix byte for byte.
function ledgerFor(inputs) {
  check(Array.isArray(inputs) && inputs.length>0,"Missing cases");
  const names=new Set();
  const entries=inputs.map(item=>{
    check(typeof item.name==="string" && !names.has(item.name) &&
      ["allow","deny","observe"].includes(item.expected),"Invalid case");
    names.add(item.name);
    return {name:item.name,stage:item.source ? "check":"audit",expected:item.expected,inputId:id(item)};
  });
  return {kind:"checker",suite:id(inputs),entries};
}

function extend(previous,pin,inputs) {
  check(id(previous)===pin && previous.kind==="checker","Wrong ledger pin");
  const prefix=ledgerFor(inputs.slice(0,previous.entries.length));
  check(id(prefix)===pin && inputs.length>previous.entries.length,"Ledger history must be preserved");
  return ledgerFor(inputs);
}

function enforce(before,after,ledger,pin) {
  check(digest(pin) && id(ledger)===pin,"Missing or changed external ledger");
  if (before.version===1) {
    shape(ledger,["kind","function","parameters","examples"]);
    check(ledger.kind==="policy" && ledger.function===before.function &&
      id(ledger.parameters)===id(before.parameters) && Array.isArray(ledger.examples) &&
      ledger.examples.length,"Missing product observations or wrong target");
    const table=compile(after).table;
    const byte=v=>Number.isInteger(v)&&v>=0&&v<256;
    for (const ex of ledger.examples) {
      shape(ex,["args","expected"]);
      check(Array.isArray(ex.args) && ex.args.length===2 && ex.args.every(byte) &&
        (byte(ex.expected) || ex.expected===null),"Malformed product observation");
      const row=table[ex.args[0]*256+ex.args[1]];
      check(ex.expected===null ? row===null : row?.length===1 && row[0]===ex.expected,
        "Proposed policy contradicts a protected observation at "+ex.args.join(", "));
    }
    return;
  }
  shape(ledger,["kind","suite","entries"]);
  check(ledger.kind==="checker" && ledger.suite===before.suite && ledger.suite===after.suite &&
    Array.isArray(ledger.entries) && ledger.entries.length===before.rows.length,"Wrong case ledger");
  for (const [i,r] of ledger.entries.entries()) {
    shape(r,["name","stage","expected","inputId"]);
    check(digest(r.inputId) && ["name","stage","expected"].every(k=>r[k]===before.rows[i][k]),
      "A protected case has changed");
  }
}
module.exports={ledgerFor,extend,enforce};
