# Run from the project root. Fetch only data and the two verified Windows runtime DLLs.
$ErrorActionPreference = 'Stop'
$root = '.local/engine'
$commit = '9a094f80853e72e5ca4a71530363dd5ea478dcb0'
if (-not (Test-Path -LiteralPath $root)) {
  git clone --depth 1 --branch v0.25.0 --filter=blob:none --no-checkout https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git $root
}
if ((git -C $root rev-parse HEAD) -ne $commit -or (git -C $root remote get-url origin) -ne 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git') {
  throw 'Expected the pinned PoB2 v0.25.0 repository in .local/engine'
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
Write-Output 'PoB2 runtime ready. Run npm run test:engine.'
