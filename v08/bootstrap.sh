#!/usr/bin/env bash
# Prepare a disposable x86-64 Linux worker. Source bootstrap is the default.
set -euo pipefail
mode=source
if [[ ${1:-} == --community ]]; then mode=community; shift; fi
[[ $# == 1 ]] || { echo "Use bash v08/bootstrap.sh [--community] NEW_DIRECTORY" >&2; exit 2; }
root=$(realpath -m -- "$1")
cd "$(dirname "$(realpath "$0")")/.."
pin() { node -p "require('./v08/upstream.json').$1"; }
[[ $(uname -sm) == 'Linux x86_64' ]] && grep -qw avx2 /proc/cpuinfo ||
  { echo "The Rattle compiler requires Linux x86-64 with AVX2" >&2; exit 2; }
tools=(node git gcc curl sha256sum)
if [[ $mode == source ]]; then tools+=(rustup); else tools+=(tar); fi
for tool in "${tools[@]}"; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 2; }
done
mkdir -- "$root"
mkdir "$root/bin"
revision=$(pin revision)
git init -q "$root/upstream"
git -C "$root/upstream" remote add origin "$(pin repository)"
git -C "$root/upstream" sparse-checkout init --no-cone
git -C "$root/upstream" sparse-checkout set --no-cone '/rattle/' '/x86-model/' '/antt/' '!/antt/mathlib/'
git -C "$root/upstream" fetch --depth=1 --no-tags --filter=blob:none origin "$revision"
git -C "$root/upstream" checkout -q --detach FETCH_HEAD
test "$(git -C "$root/upstream" rev-parse HEAD)" = "$revision"
for library in collections seplogic; do
  test -d "$root/upstream/rattle/antt/port/$library/src"
done
curl --fail --silent --show-error --location --retry 3 --proto '=https' \
  "$(pin bazeliskUrl)" -o "$root/bin/bazel"
echo "$(pin bazeliskSha256)  $root/bin/bazel" | sha256sum --check -
chmod 755 "$root/bin/bazel"
export PATH="$root/bin:$PATH"
if [[ $mode == source ]]; then
  (cd "$root/upstream/antt" && rustup target add x86_64-unknown-linux-musl)
  (cd "$root/upstream/rattle" && ./bootstrap.sh)
else
  echo "Using the unofficial rattle-automata compiler for $revision"
  curl --fail --silent --show-error --location --retry 3 --proto '=https' \
    "$(pin communityUrl)" -o "$root/rattle.tar.gz"
  echo "$(pin archiveSha256)  $root/rattle.tar.gz" | sha256sum --check -
  # Read only one regular member and never unpack paths from the archive.
  entry=$(tar -tzf "$root/rattle.tar.gz" | grep -Ex '(\./)?rattle')
  [[ $entry == rattle || $entry == ./rattle ]]
  mkdir -p "$root/upstream/rattle/build"
  binary="$root/upstream/rattle/build/rattle"
  tar -xOzf "$root/rattle.tar.gz" -- "$entry" > "$binary"
  echo "$(pin compilerSha256)  $binary" | sha256sum --check -
  chmod 755 "$binary"
fi
echo "Run the proof checks from the Guarantee Lab root"
printf 'PATH=%q:"$PATH" node v08/native.js verify %q\n' "$root/bin" "$root/upstream/rattle"
