#!/usr/bin/env bash
# Apply only reviewed source edits to the disposable v08 checkout.
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
cd "${1:?expected disposable checkout}"
test "$(git rev-parse HEAD)" = "3237c1496bb7566637d2bacf51c67d8c984d4e56"
test -z "$(git status --porcelain --untracked-files=no)"
case "${2:-repair}" in
  repair|initial) patch=${2:-repair} ;;
  *) exit 2 ;;
esac
first=rattle/compiler/syntax/expand/src/splice/eager.rt
second=rattle/compiler/syntax/expand/src/rs_text.rt
echo "56f9f5260a77c9c8f5c7e0ad6a8bedffed8b48b21f4f4c4814271b38202ad3f9  $first" | sha256sum -c -
echo "6d02b963e8759d0dcb311e4877b8fceabca25bc72fc99c408d66dcaa6c148d2f  $second" | sha256sum -c -
git apply --unidiff-zero --whitespace=error --include="$first" --include="$second" "$dir/$patch.patch"
diff -u <(printf '%s\n' "$second" "$first") <(git diff --name-only)
sha256sum -c "$dir/$patch.sha256"
