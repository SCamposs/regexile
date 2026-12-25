# Run from the project root. Fetch only data and the two verified Windows runtime DLLs.
param([switch]$Desktop)

$ErrorActionPreference = 'Stop'
$root = if ($Desktop) { '.local/engine-desktop' } else { '.local/engine' }
$version = if ($Desktop) { '0.28.0' } else { '0.25.0' }
$commit = if ($Desktop) { 'e149e23ace8f0af29a50b385d0703c28b3b74701' } else { '9a094f80853e72e5ca4a71530363dd5ea478dcb0' }
if (-not (Test-Path -LiteralPath $root)) {
  git clone --depth 1 --branch "v$version" --filter=blob:none --no-checkout https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git $root
  if ($LASTEXITCODE -ne 0) { throw "Could not clone PoB2 v$version" }
}
if ((git -C $root rev-parse HEAD) -ne $commit -or (git -C $root remote get-url origin) -ne 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git') {
  throw "Expected the pinned PoB2 v$version repository in $root"
}
$files = git -C $root ls-tree -r HEAD -- src runtime/lua runtime/lua51.dll runtime/lua-utf8.dll LICENSE.md |
  Where-Object { $_ -match '\.(lua|dll|md|txt|json|xml|csv)$' }
$shas = @($files | ForEach-Object { ($_ -split '\s+')[2] } | Sort-Object -Unique)
for ($i=0; $i -lt $shas.Count; $i+=200) {
  $batch = $shas[$i..([Math]::Min($i+199,$shas.Count-1))]
  git -C $root -c fetch.negotiationAlgorithm=noop fetch --no-tags --no-write-fetch-head --filter=blob:none origin @batch
  if ($LASTEXITCODE -ne 0) { throw "Could not verify object batch $i" }
}
git -C $root restore --source=HEAD --worktree -- 'src/*.lua' 'src/*.txt' runtime/lua runtime/lua51.dll runtime/lua-utf8.dll LICENSE.md
if ($LASTEXITCODE -ne 0) { throw 'PoB2 checkout failed' }
if ((Get-FileHash "$root/runtime/lua51.dll").Hash -ne 'B11AD41B03D7AABE379FC38C1A490CFC53D7AB7D4D99C5BFADBBB27C09883E29' -or
    (Get-FileHash "$root/runtime/lua-utf8.dll").Hash -ne '5F731810915F3EE060EA9DE81D128DA59130C5B48F2924DBB311AC66607319A3') {
  throw 'LuaJIT runtime integrity check failed'
}
gcc -O2 -Wall -o "$root/host.exe" scripts/engine/host.c
if ($LASTEXITCODE -ne 0) { throw 'Build the host with MinGW-w64 GCC.' }
if ($Desktop) {
  Copy-Item -LiteralPath 'scripts/engine/calculate.lua' -Destination "$root/calculate.lua"
  @{version=$version; revision=$commit} | ConvertTo-Json -Compress | Set-Content -LiteralPath "$root/runtime.json" -Encoding ascii
  node --input-type=module -e "import { applyReverie } from './scripts/engine/reverie.mjs'; applyReverie(process.argv[1])" $root
  if ($LASTEXITCODE -ne 0) { throw 'Review the desktop flask integration before packaging.' }
}
Write-Output "PoB2 v$version runtime ready in $root. Run npm run test:engine."
