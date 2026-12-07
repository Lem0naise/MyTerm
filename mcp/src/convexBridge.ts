export interface VerifiedUser {
  userId: string;
  email: string | null;
  name: string | null;
}

interface BridgeSuccess<T> {
  ok: true;
  result: T;
}

interface BridgeError {
  ok?: false;
  error?: string;
}

/**
 * Calls the authenticated `/mcp-bridge` HTTP action on the Convex deployment,
 * scoped to a single verified `userId`.
 */
export class ConvexBridge {
  private readonly endpoint: string;
  private readonly secret: string;
  private readonly userId: string;

  constructor(convexSiteUrl: string, secret: string, userId: string) {
    this.endpoint = `${convexSiteUrl.replace(/\/+$/, "")}/mcp-bridge`;
    this.secret = secret;
    this.userId = userId;
  }

  async call<T = unknown>(
    op: string,
    args: Record<string, unknown> = {},
  ): Promise<T> {
    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.secret}`,
      },
      body: JSON.stringify({ userId: this.userId, op, args }),
    });

    const data = (await res.json().catch(() => ({}))) as
      | BridgeSuccess<T>
      | BridgeError;

    if (!res.ok || !("ok" in data) || !data.ok) {
      const msg =
        ("error" in data && data.error) ||
        `Convex bridge error (${res.status})`;
      throw new Error(msg);
    }

    return data.result;
  }
}

interface ConvexApiResponse<T> {
  status: "success" | "error";
  value?: T;
  errorMessage?: string;
}

/**
 * Verifies a user's MyTerm email + password directly against Convex Auth
 * (`auth:signIn` + `users:viewer`), returning the canonical Convex user ID.
 */
export async function verifyConvexCredentials(
  convexUrl: string,
  email: string,
  password: string,
): Promise<VerifiedUser> {
  const base = convexUrl.replace(/\/+$/, "");

  const signInRes = await fetch(`${base}/api/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "auth:signIn",
      args: {
        provider: "password",
        params: {
          email: email.trim(),
          password,
          flow: "signIn",
        },
      },
      format: "json",
    }),
  });

  const signInJson = (await signInRes.json().catch(() => null)) as
    | ConvexApiResponse<{ tokens?: { token?: string } }>
    | null;

  if (
    !signInRes.ok ||
    !signInJson ||
    signInJson.status !== "success" ||
    !signInJson.value?.tokens?.token
  ) {
    throw new Error("Invalid email or password");
  }

  const token = signInJson.value.tokens.token;

  const viewerRes = await fetch(`${base}/api/query`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      path: "users:viewer",
      args: {},
      format: "json",
    }),
  });

  const viewerJson = (await viewerRes.json().catch(() => null)) as
    | ConvexApiResponse<{ id: string; email: string | null; name: string | null } | null>
    | null;

  if (
    !viewerRes.ok ||
    !viewerJson ||
    viewerJson.status !== "success" ||
    !viewerJson.value?.id
  ) {
    throw new Error("Could not load user profile after sign-in");
  }

  return {
    userId: viewerJson.value.id,
    email: viewerJson.value.email,
    name: viewerJson.value.name,
  };
}
