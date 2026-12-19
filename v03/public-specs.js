"use strict";
const path = require("node:path");
const {read} = require("./cli.js");
const {generate} = require("./spec.js");

const jsCases = ["d3-bisect","date-overlap","ramda-swap","underscore-index"];
const installedCases = ["empty-prefix","utf8-signature","png-transparency"];

function prepare() {
  const specs = new Map(), artifacts = {};
  for (const id of [...jsCases,...installedCases]) {
    const s = generate(read(path.join(__dirname,"requirements",id+".txt")));
    specs.set(id,s);
    artifacts[id] = {...s.meta,policy:s.policy,rattle:s.rattle};
  }
  return {specs,artifacts};
}

if (require.main === module) console.log(JSON.stringify(prepare().artifacts,null,2));
module.exports = {prepare,jsCases,installedCases};
