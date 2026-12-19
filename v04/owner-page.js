"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {prepare,readJSON} = require("./gate.js");

function page(bundle) {
  const {session}=prepare(bundle);
  const form=session.tree();
  const template=fs.readFileSync(path.join(__dirname,"owner.html"),"utf8");
  // Only validated function/parameter names, numbers, digests and question
  // paths travel to the owner. Do not put free-form brief text in this page.
  const data=JSON.stringify(form).replaceAll("<","\\u003c");
  return template.replace("<!-- FORM_DATA -->",() => data);
}

if (require.main===module) {
  try {
    if (process.argv.length!==4) throw Error("Use node v04/owner-page.js REVIEW.json NEW.html");
    fs.writeFileSync(process.argv[3],page(readJSON(process.argv[2])),{flag:"wx"});
  } catch (e) {
    console.error(e.message);
    process.exitCode=2;
  }
}
module.exports={page};
