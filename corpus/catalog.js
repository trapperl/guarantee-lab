"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {defects4j} = require("./protocol.json");
const {verifyFiles} = require("./integrity.js");
const previous = require("../historical/cases.json");
const cases = require("./development.json");
const lines = fs.readFileSync(path.join(__dirname, "development.json"), "utf8").split("\n");
const anchor = id => lines.findIndex(line => line === '    "id": "' + id + '",') + 1;
const base = "https://github.com/rjust/defects4j/blob/" + defects4j + "/framework/projects/";
const code = s => "`" + s.replaceAll("|","\\|") + "`";
verifyFiles();
console.log(`# Development catalog

The 80 bug IDs link to the modeled cases. The evidence links point to upstream fixes or the pinned Defects4J snapshot. The witness column shows the modeled change at one regression input. See each record for the input labels, assumptions, trigger, revisions and complete policy.

## Original seven

| Case | Project | Regression | Inputs | Evidence |
|---|---|---|---:|---|`);
for (const c of previous) {
  console.log(`| [${c.id}](../historical/${c.id}) | ${c.project} | ${c.title} | ${c.inputs} | [fix](https://github.com/${c.project}/commit/${c.fix}) · [test](${c.test}) |`);
}
const names = {
  Cli:"Apache Commons CLI", Closure:"Google Closure Compiler", Collections:"Apache Commons Collections",
  JacksonCore:"Jackson Core", JacksonDatabind:"Jackson Databind", JacksonXml:"Jackson XML",
  Jsoup:"jsoup", JxPath:"Apache Commons JXPath", Lang:"Apache Commons Lang", Math:"Apache Commons Math", Mockito:"Mockito"
};
for (const [project, name] of Object.entries(names)) {
  const records = cases.filter(c => c.project === project);
  const root = base + project + "/";
  console.log(`
## ${name}

[${records.length} cases · revision list](${root}active-bugs.csv)

| Case | Regression | Witness before → after | Inputs | Evidence |
|---|---|---|---:|---|`);
  for (const c of records) {
    const [, , b, a] = c.witness;
    const line = anchor(c.id);
    if (!line) throw Error("No source line for " + c.id);
    const links = `[patch](${root}patches/${c.bug}.src.patch) · [trigger](${root}trigger_tests/${c.bug})`;
    console.log(`| [${c.id}](development.json#L${line}) | ${c.title} | ${code(c.outputs[b])} → ${code(c.outputs[a])} | ${c.x.length * c.y.length} | ${links} |`);
  }
  if (project === "Cli") console.log("\nCli-11 and Cli-12 share a report URL in the upstream metadata. Their fixes, tests and behavior differ. Cli-11 concerns an empty argument name in help text. Cli-12 concerns an equals sign in a short option.");
}
