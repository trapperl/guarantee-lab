"use strict";
// English surface syntax. No candidate code or earlier policy is an input.
const relations = new Map([
  ["less than","<"], ["below","<"], ["greater than",">"], ["above",">"],
  ["at most","<="], ["at least",">="], ["equal to","=="], ["not equal to","!="]
]);
const inverse = {"<":">=", "<=":">", "==":"!=", "!=":"==", ">=":"<", ">":"<="};
const negate = ([l,op,r]) => [l,inverse[op],r];
const identifier = /^[a-z][a-z0-9_]{0,63}$/;
function fail(line, message) { throw Error("Requirement line " + line + " — " + message); }

function parseRequirements(source) {
  if (typeof source !== "string" || source.length > 16384) throw Error("Expected at most 16,384 characters");
  const lines = source.split(/\r?\n/).map((text,i) => ({line:i+1,text:text.trim().replace(/[ \t]+/g," ")}))
    .filter(r => r.text.length);
  if (!lines.length) throw Error("Empty requirements");
  const header = lines.shift();
  const match = /^Function (\w+)\((\w+), ?(\w+)\)\.$/.exec(header.text) ??
    /^The (\w+) function takes (\w+) and (\w+)\.$/.exec(header.text);
  if (!match) fail(header.line, "Start with Function name(first, second).");
  const [,name,a,b] = match;
  if (![name,a,b].every(s => identifier.test(s)) || a === b) {
    fail(header.line, "Use lowercase identifiers and two distinct parameter names");
  }
  const parameters = [a,b], scope = [], rules = [];
  function operand(text,line) {
    if (parameters.includes(text)) return text;
    if (/^(0|[1-9][0-9]{0,2})$/.test(text) && Number(text) <= 255) return Number(text);
    fail(line,"Expected a named input or a byte, got " + JSON.stringify(text));
  }
  function comparison(text,line) {
    const parts = /^(\w+) is ([a-z ]+) (\w+)$/.exec(text);
    const op = parts && relations.get(parts[2]);
    if (!op) fail(line,"Unknown comparison " + JSON.stringify(text));
    return [operand(parts[1],line),op,operand(parts[3],line)];
  }
  function addRule(line,condition,value) {
    if (rules.length && !rules.at(-1).test) fail(line,"A return after a default is unreachable");
    rules.push({line,test:condition === null ? null : comparison(condition,line),value:operand(value,line)});
  }
  for (const {text,line} of lines) {
    let m;
    if ((m = /^(?:Require|Only consider inputs where) (.+)\.$/.exec(text))) {
      if (rules.length) fail(line,"Set the input scope before the return rules");
      const pieces = m[1].split(/ (and|or) /);
      if (pieces.length > 3) fail(line,"Use at most two comparisons per scope sentence");
      const tests = pieces.filter((_,i) => i % 2 === 0).map(s => comparison(s,line));
      scope.push({line,tests,join:pieces[1] ?? null});
    } else if ((m = /^(?:When|If) (.+), return (\w+)\.$/.exec(text))) {
      addRule(line,m[1],m[2]);
    } else if ((m = /^(?:Return|It must return) (\w+) (?:when|if) (.+)\.$/.exec(text))) {
      addRule(line,m[2],m[1]);
    } else if ((m = /^Otherwise, (?:it must )?return (\w+)\.$/.exec(text))) {
      if (!rules.length) fail(line,"Otherwise needs an earlier condition");
      addRule(line,null,m[1]);
    } else if ((m = /^(?:Return|It must return) (\w+)\.$/.exec(text))) {
      if (rules.length) fail(line,"Use Otherwise for an explicit default");
      addRule(line,null,m[1]);
    } else {
      fail(line,"Unsupported sentence " + JSON.stringify(text));
    }
  }
  if (!rules.length) throw Error("Specify at least one result");
  if (rules.length > 9 || scope.length + rules.length > 16) throw Error("Too many rules for the Rattle fragment");
  return {name,parameters,scope,rules};
}
module.exports = {parseRequirements,negate,fail};
