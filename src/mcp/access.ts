import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { authenticate, type Identity } from "@/src/server/auth";

export const readScope = "regexile:read";
export const writeScope = "regexile:write";
export const metadataPath = "/.well-known/oauth-protected-resource/mcp";

// Token scope can narrow the grant but must never broaden it.
export type Principal = Identity & { needsWriteScope?: boolean };
export type Access = {
  origin?: string;
  metadata?: {
    resource: string;
    authorization_servers: string[];
    scopes_supported: string[];
    bearer_methods_supported: string[];
  };
  identify: (token: string) => Promise<Principal | null>;
};

const subjectList = z.array(z.strictObject({
  sub: z.string().min(1).max(512),
  userId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  canWrite: z.boolean(),
})).min(1).max(1_000);

function httpsUrl(value?: string) {
  const url = new URL(value || "");
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) {
    throw new Error("Expected a trusted HTTPS URL.");
  }
  return url;
}

export function httpAccess(env: Record<string, string | undefined>, verifyKey?: JWTVerifyGetKey): Access {
  const {
    REGEXILE_MCP_ORIGIN: origin,
    REGEXILE_MCP_ISSUER: issuer,
    REGEXILE_MCP_JWKS_URL: jwksUrl,
    REGEXILE_MCP_SUBJECTS: subjects,
  } = env;
  if (!origin && !issuer && !jwksUrl && !subjects) {
    return { identify: async token => authenticate(token) };
  }
  if (!origin || httpsUrl(origin).origin !== origin || !issuer) {
    throw new Error("Set the public HTTPS origin without a path and the exact OAuth issuer.");
  }
  httpsUrl(issuer);
  const jwks = httpsUrl(jwksUrl);
  const mapping = subjectList.parse(JSON.parse(subjects || "[]"));
  const grants = new Map(mapping.map(grant => [grant.sub, grant]));
  if (grants.size !== mapping.length) throw new Error("Duplicate OAuth subject.");

  // Only the administrator's configured JWKS is trusted. Never use a URL from a JWT.
  const keys = verifyKey ?? createRemoteJWKSet(jwks, { timeoutDuration: 3_000 });
  const resource = origin + "/mcp";
  return {
    origin,
    metadata: {
      resource,
      authorization_servers: [issuer],
      scopes_supported: [readScope, writeScope],
      bearer_methods_supported: ["header"],
    },
    async identify(token) {
      try {
        const { payload } = await jwtVerify(token, keys, {
          algorithms: ["ES256", "RS256", "PS256"],
          audience: resource,
          issuer,
          typ: "at+jwt",
          requiredClaims: ["exp", "iat", "sub", "scope"],
          maxTokenAge: "1h",
        });
        const grant = payload.sub && grants.get(payload.sub);
        if (!grant || typeof payload.scope !== "string") return null;
        const scopes = payload.scope.split(" ");
        if (!scopes.includes(readScope)) return null;
        const canWrite = grant.canWrite && scopes.includes(writeScope);
        return { userId: grant.userId, canWrite, needsWriteScope: grant.canWrite && !canWrite };
      } catch {
        // Fail closed for expired tokens, bad signatures and unavailable issuers.
        return null;
      }
    },
  };
}
