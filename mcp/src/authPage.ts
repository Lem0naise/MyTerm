function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface AuthorizePageParams {
  clientName: string;
  scopes: string[];
  stateToken: string;
  email?: string;
  error?: string;
}

export function renderAuthorizePage({
  clientName,
  scopes,
  stateToken,
  email = "",
  error,
}: AuthorizePageParams): Response {
  const scopeList =
    scopes.length > 0
      ? scopes.map((s) => `<li><code>${escapeHtml(s)}</code></li>`).join("")
      : "<li><code>mcp:read</code>, <code>mcp:write</code></li>";

  const errorBanner = error
    ? `<p class="error" role="alert">${escapeHtml(error)}</p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize MyTerm MCP</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 20px;
      background: #fdf8f3;
      color: #44403c;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: #ffffff;
      border: 1px solid #f0e4d7;
      border-radius: 18px;
      padding: 24px;
      box-shadow: 0 4px 20px rgba(68, 64, 60, 0.06);
    }
    h1 {
      margin: 0 0 6px;
      font-size: 22px;
      color: #292524;
    }
    .subtitle {
      margin: 0 0 16px;
      font-size: 14px;
      color: #78716c;
      line-height: 1.45;
    }
    .scopes {
      margin: 0 0 18px;
      padding: 12px 14px;
      background: #faf5ef;
      border-radius: 12px;
      font-size: 13px;
    }
    .scopes ul { margin: 6px 0 0; padding-left: 18px; }
    label {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: #57534e;
      margin: 0 0 6px;
    }
    input[type="email"], input[type="password"] {
      width: 100%;
      padding: 10px 12px;
      margin-bottom: 14px;
      border: 1px solid #e7ddd2;
      border-radius: 10px;
      font-size: 14px;
      color: #292524;
    }
    input:focus {
      outline: 2px solid #f4a7b9;
      border-color: #f4a7b9;
    }
    .error {
      margin: 0 0 14px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #fff1f2;
      color: #be123c;
      font-size: 13px;
    }
    .actions {
      display: flex;
      gap: 10px;
      margin-top: 6px;
    }
    button {
      flex: 1;
      padding: 10px 14px;
      border-radius: 10px;
      border: 0;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .primary {
      background: #e17b93;
      color: #ffffff;
    }
    .primary:hover { background: #d46580; }
    .secondary {
      background: #f5efe8;
      color: #57534e;
    }
    .secondary:hover { background: #ebe2d8; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Connect to MyTerm</h1>
    <p class="subtitle">
      <strong>${escapeHtml(clientName)}</strong> wants access to your MyTerm
      timetable, tasks, projects, modules, and focus sessions.
    </p>
    <div class="scopes">
      <strong>Requested access:</strong>
      <ul>${scopeList}</ul>
    </div>
    ${errorBanner}
    <form method="POST" action="/authorize">
      <input type="hidden" name="stateToken" value="${escapeHtml(stateToken)}" />
      <label for="email">MyTerm Email</label>
      <input id="email" name="email" type="email" required autocomplete="email" value="${escapeHtml(email)}" placeholder="you@university.ac.uk" />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" required autocomplete="current-password" placeholder="••••••••" />
      <div class="actions">
        <button type="submit" name="decision" value="deny" class="secondary" formnovalidate>Deny</button>
        <button type="submit" name="decision" value="approve" class="primary">Sign in &amp; Authorize</button>
      </div>
    </form>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    },
  });
}
