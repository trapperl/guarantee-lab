"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {TextDecoder} = require("node:util");
const {items} = require("./items");

const digest = s => createHash("sha256").update(s).digest("hex");
const limits = {depth:48, entries:100000, files:4096, fileBytes:512*1024,
  bytes:32*1024*1024, functions:20000, issues:100, semanticChecks:500};
const ignored = new Set([".git",".svn",".hg","node_modules","target","corpus","blind","holdout"]);
const order = (a,b) => a < b ? -1 : a > b ? 1 : 0;

// Read only ordinary source files. Never load scripts, config, macro expansions,
// build results or directory links from the project.
function readSource(file, available) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) throw Error("not a regular file");
    if (stat.size>limits.fileBytes || stat.size>available) throw Error("source byte limit reached");
    const data = Buffer.alloc(stat.size);
    let offset=0;
    while (offset<data.length) {
      const n=fs.readSync(fd,data,offset,data.length-offset,offset);
      if (!n) throw Error("source changed while reading");
      offset+=n;
    }
    const end = fs.fstatSync(fd);
    if (end.size!==stat.size || end.mtimeMs!==stat.mtimeMs) throw Error("source changed while reading");
    if (data.includes(0)) throw Error("binary source");
    return {source:new TextDecoder("utf-8",{fatal:true}).decode(data),sha256:digest(data),size:data.length};
  } finally { fs.closeSync(fd); }
}

function inventory(directory, {all=false,rust=false,retainSource=false}={}) {
  const sources=new Map();
  const root = fs.realpathSync(directory);
  if (!fs.statSync(root).isDirectory()) throw Error("Expected a Rattle project directory");
  const files=[], selected=[], warnings=[];
  let entries=0, bytes=0, ignoredTrees=0, omitted=0, discovered=0, warningCount=0, stopped=false;
  function warn(file,message,line) {
    warningCount++;
    if (warnings.length<limits.issues) warnings.push({file,line,message});
  }
  function visit(rel,depth) {
    const dir=path.join(root,rel);
    if (depth>limits.depth) return warn(rel,"directory depth limit reached");
    const names=[];
    try {
      const d=fs.opendirSync(dir);
      try {
        for(let entry;(entry=d.readSync());) {
          if (++entries>limits.entries) {
            stopped=true;
            return warn(rel||".","project entry limit reached");
          }
          names.push(entry.name);
        }
      } finally { d.closeSync(); }
    } catch(e) { return warn(rel||".","cannot read directory ("+(e.code||"error")+")"); }
    for (const name of names.sort(order)) {
      if (stopped) return;
      const file=rel ? rel+"/"+name : name;
      const absolute=path.join(root,file);
      try {
        const stat=fs.lstatSync(absolute);
        if ((stat.isDirectory() || stat.isSymbolicLink()) &&
            (ignored.has(name) || name.startsWith("bazel-"))) { ignoredTrees++; continue; }
        if (stat.isSymbolicLink()) { warn(file,"skipped symbolic link"); continue; }
        if (stat.isDirectory()) { visit(file,depth+1); continue; }
        if (!name.endsWith(".rt") && !(rust && name.endsWith(".rs"))) continue;
        if (!stat.isFile()) { warn(file,"skipped special file"); continue; }
        if (files.length>=limits.files) {
          stopped=true;
          return warn(file,"project file limit reached");
        }
        const src=readSource(absolute,limits.bytes-bytes);
        bytes+=src.size;
        const parsed=items(src.source,{offsets:retainSource});
        if(retainSource) sources.set(file,src.source);
        const record={file,sha256:src.sha256,functions:parsed.functions.length,selected:0};
        files.push(record);
        for(const w of parsed.warnings) warn(file,w.message,w.line);
        for (const fn of parsed.functions) {
          if (++discovered>limits.functions) {
            stopped=true;
            return warn(file,"project function limit reached",fn.line);
          }
          if (!all && !fn.public && !fn.traitPublic) { omitted++; continue; }
          record.selected++;
          selected.push({file,fn,sha256:src.sha256});
        }
      } catch(e) {
        warn(file,e.code ? "source unavailable ("+e.code+")" : String(e.message).slice(0,200));
      }
    }
  }
  visit("",0);
  if (!files.length) warn(".","No readable Rattle sources in the selected dialects");
  if (files.length && !selected.length) warn(".","No functions selected. Check visibility or use --all.");
  const scope={visibility:all?"all":"public",extensions:rust?[".rt",".rs"]:[".rt"]};
  const snapshot=digest(JSON.stringify({scope,files,warnings,warningCount}));
  return {snapshot,scope,files,selected,warnings,warningCount,bytes,ignoredTrees,omitted,
    ...(retainSource ? {sources} : {})};
}

module.exports={inventory,limits,digest};
