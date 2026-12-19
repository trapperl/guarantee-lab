#!/usr/bin/env bash
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
bash "$dir/apply.sh" "${1:?expected disposable checkout}"
cd "$1"
# Negative control. Apply the two changes proposed independently by both reviewers.
node - "$dir/table.json" <<'JS'
const fs = require("node:fs");
const changes = require(process.argv[2]).mutations.shared;
for (const [feature,source] of [["literals","splice/eager.rt"],["comments","rs_text.rt"]]) {
  const file = "rattle/compiler/syntax/expand/src/"+source;
  const text = fs.readFileSync(file,"utf8");
  const {find,replace} = changes[feature];
  if (text.split(find).length!==2) throw Error("Ambiguous mutation");
  fs.writeFileSync(file,text.replace(find,()=>replace));
}
JS
sha256sum -c "$dir/contrast.sha256"
echo "PROVING $(sha256sum "$dir/contrast.sha256" | cut -d' ' -f1)"
(cd rattle && bazel --ignore_all_rc_files test --keep_going --jobs=2 --color=no --noshow_progress \
  --@rules_rust//rust/toolchain/channel=nightly --incompatible_strict_action_env \
  --sandbox_default_allow_network=false --define=checked=off --lockfile_mode=off \
  --test_output=all --nocache_test_results --test_timeout=600,1800,1800,1800 \
  //compiler/syntax/expand:expansion_test \
  //compiler/syntax/expand/tests:expansion_tests_test \
  //compiler/syntax/expand/tests:expansion_tests_run)
sha256sum -c "$dir/contrast.sha256"
echo "PROVED $(sha256sum "$dir/contrast.sha256" | cut -d' ' -f1)"
