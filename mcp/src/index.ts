import {
  AuthorizationError,
  OAuthAuthorizationServer,
  OAuthResourceServer,
  authorizationErrorRedirect,
  insufficientScope,
  type AuthRequest,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import type { AuthProps, Env } from "./env";
import { ConvexBridge, verifyConvexCredentials } from "./convexBridge";
import { createMyTermMcpServer } from "./server";
import { renderAuthorizePage } from "./authPage";

const SCOPES = ["mcp:read", "mcp:write", "offline_access"];
const AUTH_STATE_PREFIX = "myterm:auth_state:";
const AUTH_STATE_TTL_SECONDS = 600;

interface StoredAuthState {
  authRequest: AuthRequest;
  clientName: string;
}

interface WorkerBundle {
  publicUrl: string;
  authServer: OAuthAuthorizationServer<Env>;
  resourceServer: OAuthResourceServer<Env, AuthProps>;
}

let cachedBundle: WorkerBundle | null = null;

function buildBundle(env: Env): WorkerBundle {
  const publicUrl = env.PUBLIC_URL.replace(/\/+$/, "");
  if (cachedBundle && cachedBundle.publicUrl === publicUrl) {
    return cachedBundle;
  }

  const mcpUrl = `${publicUrl}/mcp`;
  const allowedHostnames = env.ALLOWED_HOSTNAMES
    ? env.ALLOWED_HOSTNAMES.split(",")
        .map((h) => h.trim())
        .filter(Boolean)
    : undefined;

  const authServer = new OAuthAuthorizationServer<Env>({
    issuer: publicUrl,
    resources: [mcpUrl],
    scopesSupported: SCOPES,
    clientIdMetadataDocumentEnabled: true,
    clientRegistrationEndpoint: "/oauth/register",
  });

  const mcpHandler = createMcpHandler(
    () => {
      const authCtx = getMcpAuthContext();
      const props = authCtx?.props as AuthProps | undefined;
      if (!props?.userId) {
        throw new Error("Missing authenticated user context");
      }
      const bridge = new ConvexBridge(
        env.CONVEX_SITE_URL,
        env.MCP_BRIDGE_SECRET,
        props.userId,
      );
      return createMyTermMcpServer(bridge);
    },
    {
      route: "/mcp",
      allowedHostnames,
    },
  );

  const resourceServer = new OAuthResourceServer<Env, AuthProps>({
    resourceMetadata: {
      resource: mcpUrl,
      authorization_servers: [publicUrl],
    },
    requiredScopes: ["mcp:read"],
    validateToken: (currentEnv) => (resource, token) =>
      authServer.validateToken<AuthProps>(resource, token, currentEnv),
    handler: {
      fetch(request, currentEnv, ctx) {
        if (!ctx.auth.scope.includes("mcp:read")) {
          return insufficientScope(ctx.auth, ["mcp:read"]);
        }
        return mcpHandler(request, currentEnv, ctx);
      },
    },
  });

  cachedBundle = { publicUrl, authServer, resourceServer };
  return cachedBundle;
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function storeAuthState(
  kv: KVNamespace,
  state: StoredAuthState,
): Promise<string> {
  const token = randomToken();
  await kv.put(`${AUTH_STATE_PREFIX}${token}`, JSON.stringify(state), {
    expirationTtl: AUTH_STATE_TTL_SECONDS,
  });
  return token;
}

async function handleAuthorizeGet(
  request: Request,
  env: Env,
  authServer: OAuthAuthorizationServer<Env>,
): Promise<Response> {
  const oauth = authServer.getOAuthApi(env);

  let authRequest: AuthRequest;
  try {
    authRequest = await oauth.parseAuthRequest(request);
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;
    if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
    return new Response(error.description, { status: 400 });
  }

  const client = await oauth.lookupClient(authRequest.clientId).catch(() => null);
  const clientName = client?.clientName || authRequest.clientId;
  const stateToken = await storeAuthState(env.OAUTH_KV, {
    authRequest,
    clientName,
  });

  return renderAuthorizePage({
    clientName,
    scopes: authRequest.scope,
    stateToken,
  });
}

async function handleAuthorizePost(
  request: Request,
  env: Env,
  authServer: OAuthAuthorizationServer<Env>,
): Promise<Response> {
  const form = await request.formData();
  const stateToken = String(form.get("stateToken") ?? "");
  const decision = String(form.get("decision") ?? "approve");
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");

  if (!stateToken) {
    return new Response("Missing authorization state", { status: 400 });
  }

  const key = `${AUTH_STATE_PREFIX}${stateToken}`;
  const raw = await env.OAUTH_KV.get(key);
  if (!raw) {
    return new Response(
      "Authorization session expired. Please restart sign-in from your MCP client.",
      { status: 400 },
    );
  }
  await env.OAUTH_KV.delete(key);

  const stored = JSON.parse(raw) as StoredAuthState;
  const { authRequest, clientName } = stored;

  if (decision === "deny") {
    const deniedUrl = authorizationErrorRedirect(
      authRequest,
      "access_denied",
      "The user denied the authorization request.",
    );
    return Response.redirect(deniedUrl, 302);
  }

  if (!email || !password) {
    const nextToken = await storeAuthState(env.OAUTH_KV, stored);
    return renderAuthorizePage({
      clientName,
      scopes: authRequest.scope,
      stateToken: nextToken,
      email,
      error: "Please enter both your email and password.",
    });
  }

  let user;
  try {
    user = await verifyConvexCredentials(env.CONVEX_URL, email, password);
  } catch (err) {
    const nextToken = await storeAuthState(env.OAUTH_KV, stored);
    return renderAuthorizePage({
      clientName,
      scopes: authRequest.scope,
      stateToken: nextToken,
      email,
      error: err instanceof Error ? err.message : "Invalid email or password",
    });
  }

  const oauth = authServer.getOAuthApi(env);
  const requested = authRequest.scope.filter((s) => SCOPES.includes(s));
  const grantedScopes = requested.length > 0 ? requested : ["mcp:read", "mcp:write"];

  const { redirectTo } = await oauth.completeAuthorization({
    request: authRequest,
    userId: user.userId,
    metadata: { label: clientName },
    scope: grantedScopes,
    props: {
      userId: user.userId,
      email: user.email,
      name: user.name,
    } satisfies AuthProps,
  });

  return Response.redirect(redirectTo, 302);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { authServer, resourceServer } = buildBundle(env);

    if (url.pathname === "/health") {
      return new Response(JSON.stringify({ ok: true, service: "myterm-mcp" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.pathname === "/authorize") {
      if (request.method === "GET") {
        return handleAuthorizeGet(request, env, authServer);
      }
      if (request.method === "POST") {
        return handleAuthorizePost(request, env, authServer);
      }
      return new Response("Method Not Allowed", { status: 405 });
    }

    if (
      url.pathname === "/mcp" ||
      url.pathname.startsWith("/mcp/") ||
      url.pathname.startsWith("/.well-known/oauth-protected-resource")
    ) {
      return resourceServer.fetch(request, env, ctx);
    }

    return authServer.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
