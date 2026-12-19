#!/usr/bin/env bash
# Disposable Linux checkout from v08/bootstrap.sh. Never run a PR's build scripts.
set -euo pipefail
cd "${1:?expected disposable upstream checkout}"
base=3237c1496bb7566637d2bacf51c67d8c984d4e56
test "$(git rev-parse HEAD)" = "$base"
test -z "$(git status --porcelain --untracked-files=no)"
check_source() {
  local rev=$1
  shift
  git fetch --depth=1 --filter=blob:none --no-tags origin "$rev"
  test "$(git rev-parse FETCH_HEAD)" = "$rev"
  diff -u <(printf '%s\n' "$@" | sort) <(git diff --no-renames --name-only "$base" "$rev")
  for file in "$@"; do
    test "$(git ls-tree "$rev" -- "$file" | cut -c1-6)" = 100644
  done
}
first=e1228fad8c3689700d1053976915e9854cc70b55
second=28d630d37168ee4c0d138de995e2e62544b3719d
check_source "$first" \
  rattle/compiler/syntax/expand/src/splice/eager.rt rattle/tests/dialect/scopes/src/literals.rs
check_source "$second" \
  rattle/compiler/syntax/expand/src/rs_text.rt rattle/compiler/syntax/expand/tests/src/characters.rt \
  rattle/third_party/rust/compiler/syntax/expand/src/docs.rt
failed=0
for rev in "$base" "$first" "$second"; do
  git checkout -q --detach "$rev"
  test "$(git rev-parse HEAD)" = "$rev"
  echo "BEGIN $rev"
  if (cd rattle && bazel --ignore_all_rc_files test --keep_going --jobs=2 --color=no --noshow_progress \
      --@rules_rust//rust/toolchain/channel=nightly --incompatible_strict_action_env \
      --sandbox_default_allow_network=false --define=checked=off --lockfile_mode=off \
      --test_output=all --nocache_test_results --test_timeout=600,1800,1800,1800 \
      //compiler/syntax/expand:expansion_test \
      //compiler/syntax/expand/tests:expansion_tests_test \
      //compiler/syntax/expand/tests:expansion_tests_run); then
    echo "PASS $rev"
  else
    echo "INCOMPLETE $rev"
    failed=1
  fi
  test -z "$(git status --porcelain --untracked-files=no)"
done
exit "$failed"
