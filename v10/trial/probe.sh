#!/usr/bin/env bash
# Test-only instrumentation on disposable trees, separate from clean theorem runs.
set -euo pipefail
cd "${1:?expected disposable upstream checkout}"
base=3237c1496bb7566637d2bacf51c67d8c984d4e56
concat=e1228fad8c3689700d1053976915e9854cc70b55
comments=28d630d37168ee4c0d138de995e2e62544b3719d
test "$(git rev-parse HEAD)" = "$base"
test -z "$(git status --porcelain --untracked-files=no)"
git fetch --depth=1 --filter=blob:none --no-tags origin "$concat" "$comments"
expand=rattle/compiler/syntax/expand
for rev in "$base" "$concat" "$comments"; do
  # Only these immutable trees are eligible. Never import build scripts or workflows.
  test -z "$(git diff --no-renames --name-only "$base" "$rev" -- . \
    ":(exclude)$expand/src/splice/eager.rt" ":(exclude)$expand/src/rs_text.rt" \
    ":(exclude)$expand/tests/src/characters.rt" \
    ':(exclude)rattle/third_party/rust/compiler/syntax/expand/src/docs.rt' \
    ':(exclude)rattle/tests/dialect/scopes/src/literals.rs')"
  git checkout -q --detach "$rev"
  test "$(git rev-parse HEAD)" = "$rev"
  echo "PROBE $rev"
  cat >> "$expand/BUILD.bazel" <<'EOF'

load("//bazel:rules.bzl", "rattle_test")
rattle_test(
    name = "agent_probes",
    args = ["600"],
    const_eval = True,
    crate = ":expansion",
    proved = False,
)
EOF
  file="$expand/src/splice/eager.rt"
  cat >> "$file" <<'EOF'

#[test]
fn check_joining() {
    let mut control = Joining { text: String::new(), pending: Vec::new(), is_in_concat: true };
    assert!(control.add_literal(Input::source("007u32")).is_ok());
    assert!(control.text == "7");
    assert!(text_of("007f32", false).is_none());
    // A non-decimal float suffix fails before the new branch. The same
    // characters in a hexadecimal token are digits rather than a suffix.
    assert!(matches!(control.add_literal(Input::source("0b10f32")), Err(Error::CannotConcatenate)));
    assert!(control.add_literal(Input::source("0x00f32")).is_ok());
    assert!(control.text == "73890");
    let mut a = Joining { text: String::new(), pending: Vec::new(), is_in_concat: true };
    let mut b = Joining { text: String::new(), pending: Vec::new(), is_in_concat: true };
EOF
  if [[ "$rev" == "$concat" ]]; then
    cat >> "$file" <<'EOF'
    assert!(a.add_literal(Input::source("007f32")).is_ok());
    assert!(a.text == "007");
    assert!(b.add_literal(Input::source("-007f32")).is_ok());
    assert!(b.add_literal(Input::source("\"/\"")).is_ok());
    assert!(b.add_literal(Input::source("0_08f64")).is_ok());
    assert!(b.text == "-007/008");
}
EOF
  else
    cat >> "$file" <<'EOF'
    assert!(matches!(a.add_literal(Input::source("007f32")), Err(Error::CannotConcatenate)));
    assert!(matches!(b.add_literal(Input::source("-007f32")), Err(Error::CannotConcatenate)));
}
EOF
  fi
  file="$expand/src/rs_text.rt"
  cat >> "$file" <<'EOF'

#[test]
fn check_comments() {
    assert!(find_forbidden_in_rs("// x\ry\n").is_none());
    assert!(find_forbidden_in_rs("/// x\ry\n") == Some(5));
    assert!(find_forbidden_in_rs("///x\ry") == Some(4));
    let a = find_forbidden_in_rs("//// x\ry\n");
    let b = find_forbidden_in_rs("////x\ry");
    let c = find_forbidden_in_rs("//*x\ry\n");
    let d = find_forbidden_in_rs("/*/x\ry*/");
EOF
  if [[ "$rev" == "$comments" ]]; then
    echo '    assert!(a.is_none() && b.is_none() && c.is_none() && d.is_none());' >> "$file"
  else
    echo '    assert!(a == Some(6) && b == Some(5) && c == Some(4) && d == Some(4));' >> "$file"
  fi
  echo '}' >> "$file"
  (cd rattle && bazel --ignore_all_rc_files test --jobs=2 --color=no --noshow_progress \
      --@rules_rust//rust/toolchain/channel=nightly --incompatible_strict_action_env \
      --sandbox_default_allow_network=false --define=checked=off --lockfile_mode=off \
      --test_output=all --nocache_test_results //compiler/syntax/expand:agent_probes)
  echo "MATCH $rev"
  git restore -- "$expand/BUILD.bazel" "$expand/src/rs_text.rt" "$expand/src/splice/eager.rt"
done
