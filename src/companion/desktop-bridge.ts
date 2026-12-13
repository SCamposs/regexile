import { CharacterError, characterCommand } from "./character-state";

const limit = 12 * 1024 * 1024;

async function main() {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error("Request size");
    chunks.push(chunk);
  }
  return characterCommand(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

main().then(
  result => process.stdout.write(JSON.stringify(result)),
  error => process.stdout.write(JSON.stringify({
    ok: false,
    message: error instanceof CharacterError ? error.message :
      "Não foi possível abrir o estado local. Confira o perfil e as permissões da pasta.",
  })),
);
