"use strict";
const {createHash} = require("node:crypto");
const {compare} = require("../compare.js");
const {parseRequirements, negate, fail} = require("./requirements.js");
const digest = text => createHash("sha256").update(text).digest("hex");

const operators = {
  "==":(a,b) => a===b, "!=":(a,b) => a!==b,
  "<":(a,b) => a<b, "<=":(a,b) => a<=b, ">":(a,b) => a>b, ">=":(a,b) => a>=b
};

// Evaluate the requirement tree independently of the generated policy and Rattle.
function partition(ast) {
  const {scope,parameters,rules} = ast;
  const get = (v,i) => typeof v === "number" ? v : v === parameters[0] ? i >> 8 : i & 255;
  const holds = ([l,op,r],i) => operators[op](get(l,i),get(r,i));
  const universe = Array.from({length:65536}, (_,i) => i);
  let live = [{when:[], points:universe}];
  const excluded = [];

  // Split on each scope test with short circuit semantics. This explicitly
  // partitions even the excluded region and the intersection of OR clauses.
  function split(groups, test) {
    const yes = [], no = [];
    for (const g of groups) {
      const hit = [], miss = [];
      for (const i of g.points) (holds(test,i) ? hit : miss).push(i);
      if (hit.length) yes.push({when:[...g.when,test],points:hit});
      if (miss.length) no.push({when:[...g.when,negate(test)],points:miss});
    }
    return [yes,no];
  }
  for (const {tests,join,line} of scope) {
    let [yes,no] = split(live,tests[0]);
    if (join === "and") {
      const [both,onlyFirst] = split(yes,tests[1]);
      yes = both;
      no.push(...onlyFirst);
    } else if (join === "or") {
      const [onlySecond,neither] = split(no,tests[1]);
      yes.push(...onlySecond);
      no = neither;
    }
    excluded.push(...no.map(g => ({when:g.when, exclude:true})));
    live = yes;
    if (!live.length) fail(line,"Scope excludes every input pair");
    if (live.length + excluded.length > 64) fail(line,"Scope needs more than 64 policy rows");
  }
  const owner = new Int16Array(65536).fill(-1);
  const expected = new Uint8Array(65536);
  const counts = rules.map(() => 0);
  const rows = [...excluded];
  for (const {points,when} of live) {
    const active = new Set();
    for (const i of points) {
      for (const [j,r] of rules.entries()) {
        if (r.test ? !holds(r.test,i) : owner[i] !== -1) continue;
        if (owner[i] !== -1) {
          fail(r.line,`Overlaps line ${rules[owner[i]].line} at (${i >> 8}, ${i & 255})`);
        }
        owner[i] = j;
        expected[i] = get(r.value,i);
        active.add(j);
        counts[j]++;
      }
      if (owner[i] === -1) throw Error(`No return specified at (${i >> 8}, ${i & 255})`);
    }
    for (const j of active) {
      const {test,value} = rules[j];
      const guards = test ? [test] : rules.slice(0,j).map(r => negate(r.test));
      rows.push({when:[...when,...guards],allow:[value]});
    }
  }
  for (const [j,n] of counts.entries()) if (!n) fail(rules[j].line,"Return rule is unreachable");
  const indices = universe.filter(i => owner[i] !== -1);
  return {rows,indices,owner,expected,counts,holds};
}

// Normalize > and >= by reversing operands. The fragment expresses != as
// two strict inequalities, either as a union or as two guarded promises.
function atoms([l,op,r]) {
  switch (op) {
    case ">": return [r+" < "+l];
    case ">=": return [r+" ≤ "+l];
    case "<": return [l+" < "+r];
    case "<=": return [l+" ≤ "+r];
    case "==": return [l+" ≡ "+r];
    case "!=": return [l+" < "+r,r+" < "+l];
  }
}
function defaultGuard(ast,grid,j) {
  if (j === 1) return negate(ast.rules[0].test);
  // The Rattle fragment has one comparison per implication. Accept a compact
  // guard for a multi-way fallback only after checking it on the whole scope.
  for (const rule of ast.rules.slice(0,j)) {
    const [a,,b] = rule.test;
    for (const op of Object.keys(operators)) {
      const candidate = [a,op,b];
      if (grid.indices.every(i => grid.holds(candidate,i) === (grid.owner[i] === j))) return candidate;
    }
  }
  fail(ast.rules[j].line,"Cannot express this default in one guard. Write explicit When rules");
}
function render(ast,grid) {
  const {name,parameters:[a,b],scope,rules} = ast;
  const lines = ["#[total]",`pub fn ${name}(${a}: u8, ${b}: u8) -> u8`];
  function clause(kind,label,body) {
    lines.push(`    ${kind} ${label} { ${body} }`);
  }
  for (const {tests,join,line} of scope) {
    const terms = tests.flatMap(atoms);
    if (join === "and" && terms.length > 2) {
      tests.forEach((test,k) => clause("requires","scope"+line+"_"+k,atoms(test).join(" ⊎ ")));
    } else {
      if (terms.length > 2) fail(line,"This OR is too complex for a single precondition");
      clause("requires","scope"+line,terms.join(join === "and" ? " × " : " ⊎ "));
    }
  }
  for (const [j,r] of rules.entries()) {
    const post = "result ≡ " + r.value;
    const label = "line" + r.line;
    if (!r.test && j === 0) clause("ensures",label,post);
    else {
      const guards = atoms(r.test ?? defaultGuard(ast,grid,j));
      guards.forEach((g,k) => clause("ensures",label+"_"+k,g+" → "+post));
    }
  }
  if (lines.length > 18) throw Error("Generated contract exceeds 16 clauses");
  let body = String(rules.at(-1).value);
  for (const r of rules.slice(0,-1).reverse()) {
    body = `if ${r.test.join(" ")} { ${r.value} } else { ${body} }`;
  }
  return [...lines,"{","    "+body,"}",""].join("\n");
}

function generate(text) {
  const ast = parseRequirements(text);
  const grid = partition(ast);
  const requirementsSha256 = digest(text);
  const policy = {version:1,id:ast.name+"-"+requirementsSha256.slice(0,16),
    function:ast.name,parameters:ast.parameters,rows:grid.rows};
  const rattle = render(ast,grid);
  const check = compare(policy,rattle);
  if (check.verdict !== "match" || check.policyInputs !== grid.indices.length) {
    throw Error("Generated policy and reference disagree");
  }
  // A separate check binds every interpreted requirement result to the
  // generated reference, including exclusions. compare() binds it to policy.
  const model = require("../engine.js").parse(rattle);
  for (let i=0; i<65536; i++) {
    const a=i>>8, b=i&255, included=grid.owner[i] !== -1;
    if (included !== model.domain(a,b) || (included && model.run(a,b) !== grid.expected[i])) {
      throw Error(`Translation mismatch at (${a}, ${b})`);
    }
  }
  const meta = {
    format:"guarantee-lab-spec/0.3", requirementsSha256,
    policySha256:digest(JSON.stringify(policy,null,2)+"\n"), rattleSha256:digest(rattle),
    inputs:check.policyInputs, excluded:65536-check.policyInputs,
    coverage:ast.rules.map((r,j) => ({line:r.line,inputs:grid.counts[j]})),
    referenceCheck:"match", nativeProof:"not-run"
  };
  return {meta,policy,rattle,indices:grid.indices,expected:grid.expected,
    ruleLine:i => ast.rules[grid.owner[i]]?.line ?? null};
}
module.exports = {generate,digest};
