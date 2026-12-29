#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $(uname -sm) == "Linux x86_64" ]] || { echo 'Linux x64 required' >&2; exit 1; }
mkdir -p .local/reference
cache="$PWD/.local"
scratch=$(mktemp -d "$cache/engine-build.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT

# The published package contains the exact PoB2 data and Reverie patch used for parity.
archive=Regexile-Companion-v1.10.1-windows-x64.zip
zip="$cache/reference/$archive"
if [[ ! -f "$zip" ]]; then
  curl -fLsS --proto '=https' "https://github.com/SCamposs/regexile/releases/download/companion-v1.10.1/$archive" -o "$scratch/$archive"
  zip="$scratch/$archive"
fi
echo "2edd9450312229b1a716386959f6fea06473cf0fcd5ef036a9d066f4c1f7874d  $zip" | sha256sum -c -
if [[ "$zip" == "$scratch/$archive" ]]; then
  mv "$zip" "$cache/reference/"
  zip="$cache/reference/$archive"
fi
unzip -q "$zip" 'engine/src/*' 'engine/runtime/lua/*' engine/LICENSE.md engine/runtime.json -d "$scratch"
engine="$scratch/engine"
# Recent LuaJIT accepts #! but rejects the upstream #@ launcher marker.
find "$engine/src" -name '*.lua' -exec sed -i '1s/^#@/--#@/' {} +
cp scripts/engine/calculate.lua "$engine/"
node --input-type=module -e "import { applyReverie } from './scripts/engine/reverie.mjs'; applyReverie(process.argv[1])" "$engine"

checkout() {
  local folder="$1" url="$2" revision="$3"
  if [[ ! -d "$cache/$folder/.git" ]]; then
    git init -q "$cache/$folder"
  fi
  if ! git -C "$cache/$folder" cat-file -e "$revision^{commit}" 2>/dev/null; then
    git -C "$cache/$folder" fetch --depth 1 "$url" "$revision"
  fi
  mkdir "$scratch/$folder"
  git -C "$cache/$folder" archive "$revision" | tar -x -C "$scratch/$folder"
}
checkout luajit https://github.com/LuaJIT/LuaJIT.git b82d612fe6d4d9901e63cb9fb9d7ddd201b03180
checkout utf8 https://github.com/starwing/luautf8.git 6edea8425e5a0f87256c17c941ce4e8085b13ec3
make -s -C "$scratch/luajit" -j4 BUILDMODE=static
gcc -O2 -Wall -I"$scratch/luajit/src" scripts/engine/host-linux.c "$scratch/utf8/lutf8lib.c" \
  "$scratch/luajit/src/libluajit.a" -lm -ldl -o "$engine/regexile-engine"
cp "$scratch/luajit/COPYRIGHT" "$engine/LICENSE-LuaJIT"
cp "$scratch/utf8/LICENSE" "$engine/LICENSE-luautf8"
if [[ -d "$cache/engine-linux" ]]; then
  mv "$cache/engine-linux" "$scratch/previous"
fi
mv "$engine" "$cache/engine-linux" || {
  if [[ -d "$scratch/previous" ]]; then mv "$scratch/previous" "$cache/engine-linux"; fi
  exit 1
}
echo 'Run REGEXILE_ENGINE_ROOT=.local/engine-linux npm run test:engine'
