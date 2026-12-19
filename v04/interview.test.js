"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {Readable, PassThrough} = require("node:stream");
const {interview} = require("./interview.js");

const questions = [
  {id:"a", args:[3, 4], prompt:"First input?"},
  {id:"b", args:[5, 6], prompt:"Second input?"}
];
function session(status = "complete") {
  return {
    start:() => ({version:"guarantee-lab-intent/1", challengeId:"sample", answers:[]}),
    next({answers}) {
      for (const [i, a] of answers.entries()) {
        if (a.id !== questions[i]?.id || String(a.args) !== String(questions[i].args) ||
            !(a.expected === null || Number.isInteger(a.expected) && a.expected >= 0 && a.expected <= 255))
          throw Error("Bad replay");
      }
      const question = questions[answers.length];
      return question ? {status:"question", question} : {status};
    }
  };
}
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(process.cwd(), "test-interview-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return path.join(dir, "answers.json");
}
function run(file, data, stub = session()) {
  const input = typeof data === "string" ? Readable.from([data]) : data;
  return interview(stub, file, {input, output:new PassThrough()});
}
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));

test("piped replies reject malformed answers and consume exactly one reply per question", async t => {
  const file = fixture(t);
  const output = new PassThrough();
  const input = Readable.from(["-1\n256\n2.0\n1e1\n0xff\nnull\n0\r", "\n255\n42\n"]);
  const result = await interview(session(), file, {input, output});
  assert.deepEqual(result, {status:"complete"});
  assert.deepEqual(read(file).answers, [
    {id:"a", args:[3, 4], expected:0}, {id:"b", args:[5, 6], expected:255}
  ]);
  const text = output.read().toString();
  assert.equal(text.match(/First input\?/g).length, 7);
  assert.equal(text.match(/Second input\?/g).length, 1);
});

test("blank, unsure, quit and EOF keep the current question unanswered", async t => {
  for (const pause of [" \n1\n", "UnSure\n1\n", "quit\n1\n", ""]) {
    const file = fixture(t);
    const state = await run(file, pause);
    assert.deepEqual(state, {status:"question", question:questions[0]});
    assert.deepEqual(read(file), session().start());
    assert.equal(fs.existsSync(file + ".lock"), false);
  }
});

test("exclude is explicit, progress survives EOF, resume replays and stops at the public outcome", async t => {
  for (const status of ["complete", "needs-revision", "inconsistent"]) {
    const file = fixture(t);
    assert.deepEqual(await run(file, " exclude \n"), {status:"question", question:questions[1]});
    assert.deepEqual(read(file).answers, [{id:"a", args:[3, 4], expected:null}]);
    assert.deepEqual(await run(file, "39\n", session(status)), {status});
    assert.equal(read(file).answers[1].expected, 39);
    const before = fs.statSync(file).ino;
    assert.deepEqual(await run(file, "14\n", session(status)), {status});
    assert.equal(fs.statSync(file).ino, before);
  }
});

test("progress is saved before asking again and a competing interview is refused", async t => {
  const file = fixture(t);
  const input = new PassThrough();
  const output = new PassThrough();
  const prompted = new Promise(resolve => output.on("data", chunk => {
    if (chunk.toString().includes("Second input?")) resolve();
  }));
  const pending = interview(session(), file, {input, output});
  input.write("7\n");
  await prompted;
  assert.equal(read(file).answers[0].expected, 7);
  await assert.rejects(run(file, "9\n"), {code:"EEXIST"});
  input.end("quit\n");
  assert.equal((await pending).status, "question");
  assert.equal(read(file).answers.length, 1);
});

test("unrelated data, invalid replay, links and collisions are left alone", async t => {
  const file = fixture(t);
  const start = session().start();
  for (const raw of ["not json", "{}", JSON.stringify({...start, other:true}),
    JSON.stringify({...start, challengeId:"different"}),
    JSON.stringify({...start, answers:[{id:"b", args:[5, 6], expected:0}]})]) {
    fs.writeFileSync(file, raw);
    await assert.rejects(run(file, "1\n"));
    assert.equal(fs.readFileSync(file, "utf8"), raw);
  }
  fs.writeFileSync(file, JSON.stringify(start));
  fs.symlinkSync(file, file + ".symlink");
  await assert.rejects(run(file + ".symlink", "1\n"));
  fs.linkSync(file, file + ".hardlink");
  await assert.rejects(run(file, "1\n"));
  assert.deepEqual(read(file), start);
});

test("external edits, deletion and replacement stop the interview without overwriting anything", async t => {
  for (const change of ["edit", "remove", "replace"]) {
    const file = fixture(t);
    const input = new PassThrough();
    const pending = run(file, input);
    if (change === "edit") fs.writeFileSync(file, "keep this");
    if (change === "remove") fs.unlinkSync(file);
    if (change === "replace") {
      fs.copyFileSync(file, file + ".new");
      fs.renameSync(file + ".new", file);
    }
    input.end("4\n");
    await assert.rejects(pending, /changed/);
    if (change === "edit") assert.equal(fs.readFileSync(file, "utf8"), "keep this");
    if (change === "remove") assert.equal(fs.existsSync(file), false);
    if (change === "replace") assert.deepEqual(read(file), session().start());
    assert.equal(fs.existsSync(file + ".lock"), false);
  }
});
