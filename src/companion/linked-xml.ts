import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { POB_INPUT_BYTES } from "../domain/pob";
import { CharacterError } from "./character-state";

export async function readLinkedXml(path:string) {
  try {
    const file=await open(path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat=await file.stat();
      if (!stat.isFile() || stat.size>POB_INPUT_BYTES) throw new Error();
      const bytes=Buffer.alloc(stat.size);
      if ((await file.read(bytes)).bytesRead!==stat.size) throw new Error();
      const after=await file.stat();
      if (after.size!==stat.size || after.mtimeMs!==stat.mtimeMs) throw new Error();
      return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    } finally { await file.close(); }
  } catch {
    throw new CharacterError("Confira se o arquivo vinculado está disponível e tem até 1 MiB.");
  }
}
