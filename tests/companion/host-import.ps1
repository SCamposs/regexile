# Run with Windows PowerShell 5.1 to exercise the packaged .NET Framework pipe.
param([Parameter(Mandatory=$true)][string]$Package)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Web.Extensions
$assembly = [Reflection.Assembly]::LoadFrom((Resolve-Path (Join-Path $Package 'Regexile Companion.exe')).Path)
$type = $assembly.GetType('Regexile.Host', $true)
# Skip WPF startup. Only initialize fields needed by the real Host.Call method.
$instance = [Runtime.Serialization.FormatterServices]::GetUninitializedObject($type)
$flags = [Reflection.BindingFlags]'NonPublic,Instance'
$serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$shutdown = New-Object Threading.CancellationTokenSource
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('regexile-host-' + [guid]::NewGuid())
$worker = Join-Path $fixture 'bridge.cjs'
$null = New-Item -ItemType Directory -Path $fixture
try {
  $type.GetField('folder',$flags).SetValue($instance,$fixture)
  $type.GetField('json',$flags).SetValue($instance,$serializer)
  $type.GetField('shutdown',$flags).SetValue($instance,$shutdown)
  $call = $type.GetMethod('Call',$flags)
  @'
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => {
  input += chunk;
  if (!input.endsWith("\n")) return;
  if (process.argv[2] !== "--cancellable") process.exit(2);
  const {mode} = JSON.parse(input);
  if (mode === "wait") return;
  if (mode === "invalid") process.stdout.write("invalid");
  if (mode === "error") process.stdout.write(JSON.stringify({ok:false,message:"fixture error"}));
  if (mode === "success") process.stdout.write(JSON.stringify({ok:true,mode}));
  process.stdin.destroy();
});
process.stdin.on("end", () => {
  const {mode} = JSON.parse(input);
  process.stdout.write(JSON.stringify({ok:true,mode:mode === "wait" ? "cancelled" : "ordinary"}));
});
'@ | Set-Content -LiteralPath $worker -Encoding ASCII
  function Start-BridgeProbe([string]$mode,[bool]$managed=$true,[int]$seconds=5) {
    $command = $serializer.DeserializeObject('{"mode":"' + $mode + '"}')
    return $call.Invoke($instance,@($command,$seconds,$true,$managed))
  }
  function Assert-BridgeFailure([string]$mode,[string]$expected) {
    $task = Start-BridgeProbe $mode $true 2
    try { $null = $task.GetAwaiter().GetResult() }
    catch {
      $cause = $_.Exception.GetBaseException()
      if ($cause.GetType().Name -ne 'UserError' -or $cause.Message -notlike $expected) { throw }
      return
    }
    throw "Unexpected success for $mode"
  }
  $task = Start-BridgeProbe 'success'
  if ($task.GetAwaiter().GetResult()['mode'] -ne 'success') { throw 'Expected a reply before EOF' }
  $task = Start-BridgeProbe 'wait'
  $null = $type.GetMethod('CancelImport',$flags).Invoke($instance,@())
  if ($task.GetAwaiter().GetResult()['mode'] -ne 'cancelled') { throw 'Cancellation did not close stdin' }
  Assert-BridgeFailure 'error' 'fixture error'
  Assert-BridgeFailure 'invalid' '*resposta da ponte*'
  Assert-BridgeFailure 'empty' '*sem responder*'
  Assert-BridgeFailure 'wait' '*PoB2*tempo*'
  $task = Start-BridgeProbe 'ordinary' $false
  if ($task.GetAwaiter().GetResult()['mode'] -ne 'ordinary') { throw 'Normal EOF failed' }
  Write-Output 'Host import passed: delivery before EOF, cancellation, bridge errors, malformed/empty replies, timeout and ordinary EOF.'
} finally {
  $shutdown.Dispose()
  if (Test-Path -LiteralPath $worker) { Remove-Item -LiteralPath $worker }
  [IO.Directory]::Delete($fixture)
}
