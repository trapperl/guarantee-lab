#!/usr/bin/env node
"use strict";
const {extname} = require("node:path");
const {read} = require("../v03/cli.js");
const {generate} = require("../v03/spec.js");
const {checkSource} = require("../v03/source.js");

const usage = "Usage: node v06/daily.js [--json] REQUIREMENTS.txt SOURCE [SOURCE...]";

function preview([requirements, ...sources], load = read) {
  const report = {format:"guarantee-lab-daily/0.6", preview:true, nativeProof:"not-run",
    requirements, results:[]};
  try {
    if (!sources.length || [requirements, ...sources].some(arg => arg.startsWith("-"))) {
      throw Error(usage);
    }
    // Finish the independent reference before opening any candidate.
    const spec = generate(load(requirements));
    const {meta, policy, rattle} = spec;
    report.reference = {meta, policy, rattle};
    for (const file of sources) {
      try {
        const result = checkSource(spec, load(file), extname(file).slice(1));
        for (const w of Object.values(result.witnesses ?? {})) {
          const [a,b] = w.candidate.args;
          w.requirementLine = spec.ruleLine(a * 256 + b);
        }
        report.results.push({file, ...result});
      } catch (error) {
        report.results.push({file, verdict:"unassessed", reason:error.message});
      }
    }
    report.verdict = ["unassessed", "block", "review", "match"].find(
      verdict => report.results.some(result => result.verdict === verdict));
  } catch (error) {
    report.verdict = "unassessed";
    report.reason = error.message;
  }
  return report;
}

function render(report) {
  const lines = ["PREVIEW · each input is 0–255 · native proof not run"];
  if (report.reason) return [...lines, "UNASSESSED " + report.reason].join("\n");
  const {meta, policy} = report.reference;
  const call = args => `${policy.function}(${args.join(", ")})`;
  lines.push(`${report.requirements} · ${call(policy.parameters)} · ${meta.inputs} pairs in scope, ${meta.excluded} excluded`);
  for (const result of report.results) {
    const {verdict, file, reason, differences, first, witnesses} = result;
    const detail = reason ?? `${differences} differing ${differences === 1 ? "pair" : "pairs"}`;
    lines.push(`${verdict.toUpperCase()} ${file} — ${detail}`);
    if (first) {
      lines.push(`  ${call(first.args)} expected ${first.expected} (requirement line ${first.requirementLine}),` +
        ` got ${first.actual} (return line ${first.sourceLine})`);
      for (const branch of first.branches ?? []) {
        lines.push(`  condition on line ${branch.line} was ${branch.taken}`);
      }
    }
    // Rattle also reports changes to scope and permitted outcomes.
    for (const [kind, w] of Object.entries(witnesses ?? {})) {
      const {args, returned} = w.candidate;
      const issue = {
        scopeAdded: "outside the required scope",
        scopeLost: "excluded by the candidate",
        extraChoices: `contract also allows ${w.output}`,
        missingChoices: `contract disallows ${w.output}`,
        bodyOutsidePolicy: `returned ${returned}`
      }[kind];
      const expected = w.expected ? `expected ${w.expected[0]} (requirement line ${w.requirementLine}), ` : "";
      lines.push(`  ${call(args)} ${expected}${issue}`);
    }
  }
  return lines.join("\n");
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const report = preview(args.filter(arg => arg !== "--json"));
  console.log(args.includes("--json") ? JSON.stringify(report, null, 2) : render(report));
  process.exitCode = report.verdict === "match" ? 0 : report.verdict === "unassessed" ? 2 : 1;
}
module.exports = {preview, render};
