#!/usr/bin/env bash
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
cd "${1:?expected disposable checkout}"
for variant in shared rules usage; do
  for feature in literals comments; do
    bash "$dir/apply.sh" "$PWD"
    node - "$dir/table.json" "$variant" "$feature" <<'JS'
const fs=require("node:fs"),{createHash}=require("node:crypto");
const [file,variant,feature]=process.argv.slice(2);
const {find,replace}=require(file).mutations[variant][feature];
const target="rattle/compiler/syntax/expand/src/"+(feature==="comments"?"rs_text.rt":"splice/eager.rt");
const raw=fs.readFileSync(target,"utf8");
if(raw.split(find).length!==2) throw Error("Ambiguous substitution");
const body=raw.replace(find,()=>replace);
fs.writeFileSync(target,body);
console.log("ISOLATED",variant,feature,createHash("sha256").update(body).digest("hex"));
JS
    status=0
    (cd rattle && bazel --ignore_all_rc_files test --jobs=2 --color=no --noshow_progress \
      --@rules_rust//rust/toolchain/channel=nightly --incompatible_strict_action_env \
      --sandbox_default_allow_network=false --define=checked=off --lockfile_mode=off \
      --test_output=all --nocache_test_results //compiler/syntax/expand/tests:expansion_tests_run) || status=$?
    echo "BAZEL_EXIT $variant $feature $status"
    # This is an observation job. Exit 3 records a test failure. Build and setup
    # errors abort the measurement. Replay separately validates every result.
    [[ $status == 0 || $status == 3 ]] || exit "$status"
    git restore -- rattle/compiler/syntax/expand/src/{splice/eager.rt,rs_text.rt}
  done
done
