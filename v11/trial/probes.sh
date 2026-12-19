#!/usr/bin/env bash
# No PR build files or harness edits are imported. This is a disposable worker.
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
cd "${1:?expected disposable checkout}"
base=3237c1496bb7566637d2bacf51c67d8c984d4e56
concat=e1228fad8c3689700d1053976915e9854cc70b55
comments=28d630d37168ee4c0d138de995e2e62544b3719d
test "$(git rev-parse HEAD)" = "$base"
test -z "$(git status --porcelain --untracked-files=no)"
git fetch --depth=1 --filter=blob:none --no-tags origin "$concat" "$comments"
expand=rattle/compiler/syntax/expand
eager=$expand/src/splice/eager.rt
reader=$expand/src/rs_text.rt
doc=rattle/third_party/rust/compiler/syntax/expand/src/docs.rt
# The only inputs that can come from the two PRs are these reviewed source blobs.
test "$(git rev-parse "$concat:$eager")" = 295b39d8914fb9631355a893191973cad3b5a7c1
test "$(git rev-parse "$comments:$reader")" = a87ed6547e313807a959f69ed5a6ea7d3f8d4844
test "$(git rev-parse "$comments:$doc")" = 24ba8148c14b4df1a873fedde9a9937dcdd95332
failed=0
for variant in repair base upstream21 upstream22 shared rules usage; do
  echo "BEGIN $variant"
  case "$variant" in
    base) ;;
    upstream21) git restore --source="$concat" -- "$eager" ;;
    upstream22) git restore --source="$comments" -- "$reader" "$doc" ;;
    *) bash "$dir/apply.sh" "$PWD" ;;
  esac
  cat >> "$expand/BUILD.bazel" <<'EOF'

load("//bazel:rules.bzl", "rattle_test")
rattle_test(
    name = "repair_probes",
    args = ["600"],
    const_eval = True,
    crate = ":expansion",
    proved = False,
)
EOF
  node "$dir/render.js" "$expand" "$variant"
  if (cd rattle && bazel --ignore_all_rc_files test --jobs=2 --color=no --noshow_progress \
      --@rules_rust//rust/toolchain/channel=nightly --incompatible_strict_action_env \
      --sandbox_default_allow_network=false --define=checked=off --lockfile_mode=off \
      --test_output=all --nocache_test_results //compiler/syntax/expand:repair_probes); then
    echo "PASS $variant"
  else
    failed=1
    echo "INCOMPLETE $variant"
  fi
  git restore -- "$expand/BUILD.bazel" "$reader" "$eager" "$doc"
done
exit "$failed"
