"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const protocol = require("./protocol.json");

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const fileDigest = name => digest(fs.readFileSync(path.join(__dirname, "..", name)));

function verifyFiles() {
  const seal = require("./seal.json");
  assert.equal(seal.edition, protocol.edition);
  assert.equal(seal.cases, protocol.blind.cases);
  assert.equal(seal.projects, protocol.blind.projects);
  for (const files of [protocol.sha256, seal.sha256]) {
    for (const [file, expected] of Object.entries(files)) {
      assert.equal(fileDigest(file), expected, "Content changed in " + file);
    }
  }
  return seal;
}

function checkedJSON(file, expected) {
  const data = fs.readFileSync(file);
  assert.equal(digest(data), expected, "Content does not match the published commitment");
  return JSON.parse(data);
}

module.exports = {verifyFiles, checkedJSON, digest};
