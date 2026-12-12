import { createHash } from "node:crypto";
import { lookup } from "node:dns";
import { get } from "node:https";
import { isIPv4 } from "node:net";
import { POB_INPUT_BYTES } from "@/src/domain/pob/xml";
import { ServiceError } from "./contracts";

// Only the public ID syntax actually exercised with PoB2 BuildSiteTools.
export function shareId(url: string) {
  const id = /^https:\/\/pobb\.in\/([A-Za-z0-9_-]{8,48})$/.exec(url)?.[1];
  if (!id) throw new ServiceError("Only https://pobb.in/<id> links are supported. For other sites paste a PoB2 code or XML.");
  return id;
}

// IPv4 only. Reject special networks, loopback, metadata and non-public ranges.
export function publicAddress(address: string) {
  if (!isIPv4(address)) return false;
  const [a,b,c] = address.split(".").map(Number);
  return !([0,10,127].includes(a) || a >= 224 || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99)))
    || (a === 198 && ([18,19].includes(b) || (b === 51 && c === 100)))
    || (a === 203 && b === 0 && c === 113));
}

const unavailable = () => new ServiceError("Could not read this public pobb.in code. Check the link or paste the code itself.", "PROVIDER", 502);

export async function readCode(status: number | undefined, mime: string | undefined, stream: AsyncIterable<Buffer>) {
  if (status !== 200 || !/^text\/plain(?:;|$)/i.test(mime ?? "")) throw unavailable();
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > POB_INPUT_BYTES) throw unavailable();
    chunks.push(chunk);
  }
  const source = Buffer.concat(chunks).toString("utf8").trim();
  if (!/^[\w+/=-]+$/.test(source)) throw unavailable();
  return source;
}

function fetchCode(id: string, signal?: AbortSignal): Promise<string> {
  const deadline=AbortSignal.timeout(7000);
  return new Promise((accept,reject) => {
    // No redirects, pooled sockets, forwarded credentials or second DNS lookup.
    const req = get({
      hostname:"pobb.in", path:"/pob/"+id, family:4, agent:false,
      headers:{ Accept:"text/plain","Accept-Encoding":"identity" },
      signal:signal ? AbortSignal.any([deadline,signal]) : deadline,
      lookup(hostname,_options,done) {
        lookup(hostname,{ family:4 },(err,ip) => {
          if (err || !publicAddress(ip)) done(unavailable(),"",4);
          else done(null,ip,4);
        });
      },
    },res=>{
      readCode(res.statusCode,res.headers["content-type"],res).then(accept,()=>{
        res.destroy();
        reject(unavailable());
      });
    });
    req.on("error",()=>reject(unavailable()));
  });
}

export async function resolveShare(source: string, signal?: AbortSignal, expected?: string) {
  const link=source.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(link)) {
    if (expected) throw new ServiceError("Preview this new source before saving.");
    return {source};
  }
  const code=await fetchCode(shareId(link),signal);
  const digest=createHash("sha256").update(code).digest("hex");
  if (expected !== undefined && digest !== expected)
    throw new ServiceError("The shared code changed or has not been previewed. Preview again before saving.","CONFLICT",409);
  return {source:code,provider:link,providerDigest:digest};
}
