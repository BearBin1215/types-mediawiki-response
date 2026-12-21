interface PagesMiddlewareContext {
  request: Request;
  next: () => Promise<Response>;
}

const CLAUDEBOT_USER_AGENT = /\bClaudeBot(?:\/|$)/i;

export async function onRequest({ request, next }: PagesMiddlewareContext): Promise<Response> {
  const userAgent = request.headers.get("user-agent") ?? "";
  if (new URL(request.url).pathname === "/robots.txt") {
    return next();
  }

  if (CLAUDEBOT_USER_AGENT.test(userAgent)) {
    return new Response("Forbidden", {
      status: 403,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  }

  return next();
}
