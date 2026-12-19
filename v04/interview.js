"use strict";
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

function snapshot(file) {
  const stat = fs.lstatSync(file, {bigint:true, throwIfNoEntry:false});
  if (!stat) return null;
  if (!stat.isFile() || stat.nlink !== 1n) throw Error("Expected a regular transcript file without links");
  const key = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join("/");
  return {key, bytes:fs.readFileSync(file)};
}

function load(bytes, start) {
  const record = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes));
  if (record?.version !== start.version || record.challengeId !== start.challengeId ||
      !Array.isArray(record.answers) || Object.keys(record).length !== 3 ||
      !record.answers.every(a => a && Object.keys(a).sort().join(",") === "args,expected,id"))
    throw Error("File is not a transcript for this challenge");
  return record; // session.next replays the questions and validates each answer.
}

async function interview(session, file, {input = process.stdin, output = process.stderr} = {}) {
  const lock = file + ".lock";
  fs.mkdirSync(lock, {mode:0o700}); // Exclusive for the whole conversation.
  try {
    let previous = snapshot(file);
    const start = session.start();
    let record = previous ? load(previous.bytes, start) : start;
    let state = session.next(record);

    function checkUnchanged() {
      const now = snapshot(file);
      if (now?.key !== previous?.key || (now && !now.bytes.equals(previous.bytes)))
        throw Error("Transcript changed during the interview");
    }
    function save() {
      // Stage on the same filesystem. A new transcript must never replace a file.
      const temp = path.join(lock, "pending");
      const bytes = Buffer.from(JSON.stringify(record, null, 2) + "\n");
      const fd = fs.openSync(temp, "wx", 0o600);
      try {
        try {
          fs.writeFileSync(fd, bytes);
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        checkUnchanged();
        if (previous) fs.renameSync(temp, file);
        else fs.linkSync(temp, file);
      } finally {
        fs.rmSync(temp, {force:true});
      }
      previous = snapshot(file);
      if (!previous?.bytes.equals(bytes)) throw Error("Transcript changed during save");
    }

    if (!previous) save();
    if (state.status !== "question") return state;
    output.write('Enter a whole number from 0 to 255, or "exclude" to omit this input.\n' +
      'Press Enter, type "unsure" or "quit", or send EOF to pause.\n');
    const lines = readline.createInterface({
      input, output, crlfDelay:Infinity, terminal:Boolean(input.isTTY && output.isTTY)
    });
    lines.once("SIGINT", () => lines.close());
    function ask() {
      // Piped lines may already be queued when readline closes at EOF.
      if (!lines.terminal || lines.closed) return output.write(state.question.prompt + "\n");
      lines.setPrompt(state.question.prompt + " ");
      lines.prompt();
    }
    try {
      ask();
      for await (const line of lines) {
        const value = line.trim().toLowerCase();
        if (["", "unsure", "quit"].includes(value)) break;
        if (value !== "exclude" && (!/^(0|[1-9]\d{0,2})$/.test(value) || Number(value) > 255)) {
          output.write('Enter 0 through 255 or "exclude".\n');
          ask();
          continue;
        }
        const {id, args} = state.question;
        const answer = {id, args, expected:value === "exclude" ? null : Number(value)};
        record = {...record, answers:[...record.answers, answer]};
        state = session.next(record);
        save();
        if (state.status !== "question") return state;
        ask();
      }
      checkUnchanged();
      output.write("Paused. Progress saved.\n");
      return state;
    } finally {
      lines.close();
    }
  } finally {
    fs.rmdirSync(lock);
  }
}

module.exports = {interview};
