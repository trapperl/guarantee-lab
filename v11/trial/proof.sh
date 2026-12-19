#!/usr/bin/env bash
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
bash "$dir/apply.sh" "${1:?expected disposable checkout}"
cd "$1"
echo "PROVING $(sha256sum "$dir/repair.patch" | cut -d' ' -f1)"
(cd rattle && bazel --ignore_all_rc_files test --keep_going --jobs=2 --color=no --noshow_progress \
  --@rules_rust//rust/toolchain/channel=nightly --incompatible_strict_action_env \
  --sandbox_default_allow_network=false --define=checked=off --lockfile_mode=off \
  --test_output=all --nocache_test_results --test_timeout=600,1800,1800,1800 \
  //compiler/syntax/expand:expansion_test \
  //compiler/syntax/expand/tests:expansion_tests_test \
  //compiler/syntax/expand/tests:expansion_tests_run)
sha256sum -c "$dir/repair.sha256"
echo "PROVED $(sha256sum "$dir/repair.patch" | cut -d' ' -f1)"
