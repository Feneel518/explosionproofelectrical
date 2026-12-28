/** Same check Next.js uses for server actions: the Origin must match the host the browser asked for. */
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host")?.split(",")[0].trim() || request.headers.get("host") || new URL(request.url).host;
  try { return !!origin && new URL(origin).host === host; } catch { return false; }
}
