"use strict";
const report = JSON.parse(require("node:fs").readFileSync(process.argv[2],"utf8"));
console.log("## Native Rattle trial\n");
console.log("Status **" + report.status + "**. This trial cannot authorize release.\n");
console.log("| Crate | Requirement preview | Native build | Expected native result |");
console.log("| --- | --- | --- | --- |");
for (const t of report.targets)
  console.log("| " + [t.name,t.preview,t.native,t.expectedNative].join(" | ") + " |");
console.log("\nThe build log contains the source and output hashes and any open goals.");
