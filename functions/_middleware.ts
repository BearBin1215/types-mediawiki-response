interface PagesMiddlewareContext {
  request: Request;
  next: () => Promise<Response>;
}

const BLOCKED_USER_AGENT =
  /\b(?:ClaudeBot|Claude-Web|Claude-User|Claude-SearchBot|anthropic-ai)(?:\/|[\s;)]|$)/i;

export async function onRequest({ request, next }: PagesMiddlewareContext): Promise<Response> {
  const userAgent = request.headers.get("user-agent") ?? "";
  if (new URL(request.url).pathname === "/robots.txt") {
    return next();
  }

  if (BLOCKED_USER_AGENT.test(userAgent)) {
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
