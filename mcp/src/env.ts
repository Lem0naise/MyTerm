export interface AuthProps extends Record<string, unknown> {
  userId: string;
  email: string | null;
  name: string | null;
}

export interface Env {
  OAUTH_KV: KVNamespace;
  PUBLIC_URL: string;
  CONVEX_URL: string;
  CONVEX_SITE_URL: string;
  MCP_BRIDGE_SECRET: string;
  ALLOWED_HOSTNAMES?: string;
}
