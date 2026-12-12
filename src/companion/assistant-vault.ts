import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";

const credentials = z.object({
  access: z.string().min(1),
  refresh: z.string().min(1).optional(),
  expires: z.number().finite(),
  scopes: z.array(z.string()),
});

export type Credentials = z.infer<typeof credentials>;

const profile = z.object({
  id: z.uuid(),
  client: z.string().min(1),
  subject: z.string().min(1),
  tokens: credentials.optional(),
});

export type Profile = z.infer<typeof profile>;

const vault = z.object({
  host: z.uuid(),
  profiles: z.array(profile),
  active: z.uuid().optional(),
});

export type Vault = z.infer<typeof vault>;
export type Save = (data: Vault) => Promise<void>;
export type Access<T> = (data: Vault, save: Save) => Promise<T>;

export class AssistantError extends Error {}

// Use the built-in Windows provider. Only the static script goes in argv.
// Keep a FileShare.None lock for the full transaction, including token refresh.
// A terminated parent or pipe releases the lock without stale lock recovery.
const broker = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$directory = [Console]::In.ReadLine()
if ($directory -eq 'local') {
  $root = [Environment]::GetFolderPath('LocalApplicationData')
} else {
  $root = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($directory))
}
if (-not $root) { throw 'storage' }
$dir = [IO.Path]::Combine($root, 'Regexile', 'Companion')
[void][IO.Directory]::CreateDirectory($dir)
$path = [IO.Path]::Combine($dir, 'assistant.dpapi')
try {
  $lock = [IO.File]::Open("$path.lock", 'OpenOrCreate', 'ReadWrite', 'None')
} catch [System.IO.IOException] {
  [Console]::Out.WriteLine('busy')
  exit 1
}
try {
  if ([IO.File]::Exists($path)) {
    if ([IO.FileInfo]::new($path).Length -gt 1048576) { throw 'too large' }
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path), $null, 'CurrentUser')
    [Console]::Out.WriteLine([Convert]::ToBase64String($bytes))
  } else {
    [Console]::Out.WriteLine('new')
  }
  while ($line = [Console]::In.ReadLine()) {
    $raw = [Convert]::FromBase64String($line)
    $data = [Security.Cryptography.ProtectedData]::Protect($raw, $null, 'CurrentUser')
    if ($data.Length -gt 1048576) { throw 'too large' }
    $tmp = "$path.$([Guid]::NewGuid()).tmp"
    [IO.File]::WriteAllBytes($tmp, $data)
    if ([IO.File]::Exists($path)) {
      [IO.File]::Replace($tmp, $path, [System.Management.Automation.Language.NullString]::Value)
    } else {
      [IO.File]::Move($tmp, $path)
    }
    [Console]::Out.WriteLine('saved')
  }
} finally {
  $lock.Dispose()
}
`;

function powershell(script: string) {
  if (process.platform !== "win32" || !process.env.SystemRoot) {
    throw new AssistantError("O login local do ChatGPT exige Windows com DPAPI.");
  }
  const executable = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  const child = spawn(executable,
    ["-NoProfile", "-NoLogo", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true, env, stdio: ["pipe", "pipe", "ignore"] });
  child.stdin.on("error", () => child.kill());
  const exit = new Promise<boolean>((resolve) => {
    child.once("error", () => resolve(false));
    child.once("close", code => resolve(code === 0));
  });
  return { child, exit };
}

export async function openLogin(url: string) {
  if (!url.startsWith("https://auth.openai.com/api/accounts/authorize?") || /[\r\n]/.test(url)) {
    throw new AssistantError("Endereço de autorização inválido.");
  }
  const { child, exit } = powershell(
    "$ErrorActionPreference='Stop'; $url=[Console]::In.ReadLine(); Start-Process -FilePath $url"
  );
  const timer = setTimeout(() => child.kill(), 12_000);
  child.stdin.end(url + "\n");
  try {
    if (!(await exit)) throw new AssistantError("Não foi possível abrir o navegador para entrar.");
  } finally {
    clearTimeout(timer);
  }
}

// Tests pass their own private sandbox directory. No user-facing input controls this path.
export async function withVault<T>(transaction: Access<T>, isolatedDirectory?: string): Promise<T> {
  const { child, exit } = powershell(broker);
  child.stdin.write((isolatedDirectory === undefined ? "local" : Buffer.from(isolatedDirectory).toString("base64")) + "\n");
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  const storageError = new AssistantError("Não foi possível acessar o cofre protegido do Windows. Confira o perfil e a permissão do PowerShell.");
  async function readLine(): Promise<string> {
    const timer = setTimeout(() => child.kill(), 10_000);
    try {
      const { value } = await lines.next();
      if (!value) throw storageError;
      return value;
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    const encoded = await readLine();
    if (encoded === "busy") throw new AssistantError("Outra operação do ChatGPT está em andamento.");
    let data: Vault;
    try {
      data = encoded === "new" ? { host: randomUUID(), profiles: [] }
        : vault.parse(JSON.parse(Buffer.from(encoded, "base64").toString("utf8")));
    } catch {
      throw storageError;
    }
    return await transaction(data, async next => {
      child.stdin.write(Buffer.from(JSON.stringify(vault.parse(next))).toString("base64") + "\n");
      if (await readLine() !== "saved") throw storageError;
    });
  } finally {
    child.stdin.end();
    const timer = setTimeout(() => child.kill(), 2000);
    await exit;
    clearTimeout(timer);
  }
}
