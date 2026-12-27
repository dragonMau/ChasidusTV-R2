import { createRemoteJWKSet, jwtVerify } from "jose";

// Cloudflare Access adds a signed token to every request that passed the login.
// We check the signature ourselves, so nobody can get in around Access.
// Returns the person's email, or null if they are not logged in.
export async function getUser(request, env) {
  // Only for `npx wrangler dev`: set DEV_SKIP_LOGIN=yes in the file .dev.vars
  if (env.DEV_SKIP_LOGIN === "yes" && new URL(request.url).hostname === "localhost") {
    return "dev@localhost";
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;

  try {
    const keys = createRemoteJWKSet(new URL(env.ACCESS_TEAM_DOMAIN + "/cdn-cgi/access/certs"));
    const { payload } = await jwtVerify(token, keys, {
      issuer: env.ACCESS_TEAM_DOMAIN,
      audience: env.ACCESS_AUD,
    });
    return payload.email ?? null;
  } catch (error) {
    console.error("login check failed:", error.message);
    return null;
  }
}
