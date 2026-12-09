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
    onError: ({ status, code, description, internal }) => {
      console.warn(
        `OAuth error response: ${status} ${code} - ${description}`,
        internal ? JSON.stringify(internal) : "",
      );
    },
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

function decodeFormComponent(value: string): string {
  return decodeURIComponent(value.replace(/\+/g, "%20"));
}

function encodeFormComponent(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, "+");
}

/**
 * Some OAuth clients (e.g. Poke) register with one client_secret transport
 * (`client_secret_basic` or `client_secret_post`) and use the other during
 * `refresh_token`, or send an empty `client_secret=""` for public (`none`)
 * clients. Normalize the transport to match the client's registered method
 * while still letting `OAuthAuthorizationServer` verify the secret.
 */
async function normalizeTokenRequest(
  request: Request,
  env: Env,
  authServer: OAuthAuthorizationServer<Env>,
): Promise<Request> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/x-www-form-urlencoded")) {
    return request;
  }

  const rawBody = await request.text();
  const params = new URLSearchParams(rawBody);
  const authHeader = request.headers.get("Authorization") ?? "";
  const isBasic = /^Basic\s+/i.test(authHeader);
  const hasBodyId = params.has("client_id");
  const hasBodySecret = params.has("client_secret");

  // Don't touch requests that mix auth methods; let authServer reject them.
  if (isBasic && (hasBodyId || hasBodySecret)) {
    return new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: rawBody,
    });
  }

  let clientId = "";
  let clientSecret = "";
  if (isBasic) {
    try {
      const decoded = atob(authHeader.replace(/^Basic\s+/i, "").trim());
      const colon = decoded.indexOf(":");
      if (colon !== -1) {
        clientId = decodeFormComponent(decoded.slice(0, colon));
        clientSecret = decodeFormComponent(decoded.slice(colon + 1));
      }
    } catch {
      // Malformed Basic header; let authServer handle the error.
    }
  } else {
    clientId = params.get("client_id") ?? "";
    clientSecret = params.get("client_secret") ?? "";
  }

  if (clientId) {
    const client = await authServer
      .getOAuthApi(env)
      .lookupClient(clientId)
      .catch(() => null);
    const registered = client?.tokenEndpointAuthMethod;

    if (registered === "client_secret_basic" && !isBasic && clientSecret) {
      params.delete("client_id");
      params.delete("client_secret");
      const headers = new Headers(request.headers);
      headers.set(
        "Authorization",
        `Basic ${btoa(`${encodeFormComponent(clientId)}:${encodeFormComponent(clientSecret)}`)}`,
      );
      return new Request(request.url, {
        method: request.method,
        headers,
        body: params.toString(),
      });
    }

    if (registered === "client_secret_post" && isBasic && clientSecret) {
      params.set("client_id", clientId);
      params.set("client_secret", clientSecret);
      const headers = new Headers(request.headers);
      headers.delete("Authorization");
      return new Request(request.url, {
        method: request.method,
        headers,
        body: params.toString(),
      });
    }

    if (registered === "none" && !isBasic && hasBodySecret && !clientSecret) {
      params.delete("client_secret");
      return new Request(request.url, {
        method: request.method,
        headers: request.headers,
        body: params.toString(),
      });
    }
  }

  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: rawBody,
  });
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

    if (url.pathname === "/oauth/token" && request.method === "POST") {
      const normalized = await normalizeTokenRequest(request, env, authServer);
      return authServer.fetch(normalized, env, ctx);
    }

    return authServer.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
