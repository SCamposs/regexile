import { inflateSync } from "node:zlib";
import { SaxesParser } from "saxes";
import type { PobAttributes } from "./types";

export const POB_INPUT_BYTES = 1_048_576;
export const POB_XML_BYTES = 4 * POB_INPUT_BYTES;
const limits = { depth: 32, nodes: 20_000, attributes: 120_000, ms: 2_000 };

export interface Xml {
  name: string;
  attrs: PobAttributes;
  content: (Xml | string)[];
}

export function elements(parent: Xml | undefined, name?: string): Xml[] {
  return parent?.content.filter((el): el is Xml => typeof el !== "string" && (!name || el.name === name)) ?? [];
}

export function child(parent: Xml | undefined, name: string) {
  const matching = elements(parent, name);
  if (matching.length > 1) throw new Error(`The file has more than one ${name} section. Export a fresh copy.`);
  return matching[0] as Xml | undefined;
}

export function textOf(el: Xml) {
  return el.content.filter((v) => typeof v === "string").join("");
}

function decode(input: string) {
  if (typeof input !== "string" || Buffer.byteLength(input) > POB_INPUT_BYTES) {
    throw new Error("Use a PoB2 XML file or build code up to 1 MiB.");
  }
  const clean = input.trim();
  if (clean.startsWith("<")) return { source: "xml" as const, xml: clean };
  const data = clean.replace(/[\r\n\t ]/g, "").replaceAll("+", "-").replaceAll("/", "_");
  if (!data || !/^[\w-]+={0,2}$/.test(data)) {
    throw new Error("Paste a PoB2 build code or XML. Download a provider's export first, URLs are not fetched.");
  }
  const bytes = Buffer.from(data, "base64url");
  if (bytes.toString("base64url") !== data.replace(/=+$/, "")) {
    throw new Error("This build code is incomplete. Copy the full code from PoB2.");
  }
  try {
    const xml = new TextDecoder("utf-8", { fatal: true }).decode(inflateSync(bytes, { maxOutputLength: POB_XML_BYTES }));
    return { source: "code" as const, xml };
  } catch {
    throw new Error("Cannot unpack this code. Export it again in PoB2. Expanded XML must fit in 4 MiB.");
  }
}

export function checkSecrets(value: string) {
  if (/poesessid|\bregexile-session\s*=|\bBearer +[A-Za-z0-9_.~-]{24,}|\b(?:regexile_(?:mcp_token|db_auth_token|db_url|users)|access_token|refresh_token|client_secret|api[_-]?key)[\\"']*\s*[=:]|\bauthorization[\\"']*\s*:\s*[\\"']*bearer\s/i.test(value)) {
    throw new Error("Remove credentials or session data before importing this file.");
  }
}

class UnsafeXml extends Error {}

export function readPob(input: string) {
  const deadline = performance.now() + limits.ms;
  const { source, xml } = decode(input);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("DTD and custom entities are not allowed in PoB2 exports.");
  checkSecrets(xml);
  const parser = new SaxesParser({ xmlns: false });
  const container: Xml = { name: "", attrs: {}, content: [] };
  const stack = [container];
  let count = 0;
  let attrCount = 0;
  const append = (value: string) => {
    stack[stack.length - 1].content.push(value);
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("doctype", () => { throw new UnsafeXml("DTD is not supported."); });
  parser.on("processinginstruction", () => { throw new UnsafeXml("Remove XML processing instructions before importing."); });
  parser.on("attribute", ({ name }) => {
    if (++attrCount > limits.attributes || name.length > 128 || ["__proto__", "constructor", "prototype"].includes(name)) {
      throw new UnsafeXml("Unsupported attribute name or too many XML attributes.");
    }
  });
  parser.on("opentag", ({ name, attributes }) => {
    if (++count > limits.nodes || stack.length > limits.depth || name.length > 128 || Object.keys(attributes).length > 128) {
      throw new UnsafeXml("The build exceeds the XML structure limits. Export fewer sets.");
    }
    const item: Xml = { name, attrs: attributes, content: [] };
    stack[stack.length - 1].content.push(item);
    stack.push(item);
  });
  parser.on("closetag", () => {
    const el = stack.pop()!;
    checkSecrets(textOf(el));
    for (const value of Object.values(el.attrs)) checkSecrets(value);
  });
  try {
    for (let start = 0; start < xml.length; start += 16_384) {
      parser.write(xml.slice(start, start + 16_384));
      if (performance.now() > deadline) throw new UnsafeXml("Processing this build took too long. Export fewer sets.");
    }
    parser.close();
  } catch (error) {
    if (error instanceof UnsafeXml) throw error;
    throw new Error(`Invalid PoB2 XML near line ${parser.line}. Use an unmodified UTF-8 export without credentials.`);
  }
  const root = elements(container)[0];
  if (root?.name !== "PathOfBuilding2" || !child(root, "Build")) {
    throw new Error("Expected a PathOfBuilding2 export containing a Build section. PoE1 files are unsupported.");
  }
  return { source, root, xml };
}

const escapeText = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function serialize(el: Xml): string {
  const attributes = Object.entries(el.attrs).map(([key, value]) => {
    // PoB2's runtime/lua/xml.lua only decodes the five named XML entities.
    const escaped = escapeText(value).replaceAll('"', "&quot;").replaceAll("'", "&apos;");
    return ` ${key}="${escaped}"`;
  }).join("");
  const content = el.content.map((v) => typeof v === "string" ? escapeText(v) : serialize(v)).join("");
  return content ? `<${el.name}${attributes}>${content}</${el.name}>` : `<${el.name}${attributes}/>`;
}
