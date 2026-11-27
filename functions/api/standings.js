
export async function onRequest(context) {
  const key = context.env.APIFOOTBALL_KEY;

  if (!key) {
    return Response.json(
      { error: "API key not configured" },
      { status: 503 }
    );
  }

  const url = new URL(context.request.url);
  const league = url.searchParams.get("league");
  const season = url.searchParams.get("season") || "2022";

  if (!league) {
    return Response.json(
      { error: "League ID is required" },
      { status: 400 }
    );
  }

  // Cache each league and season separately
  const cacheKey = new Request(
    `${url.origin}/api/standings?league=${league}&season=${season}`
  );

  const cache = caches.default;

  // Reuse previously saved standings
  const cached = await cache.match(cacheKey);

  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Matchblast-Cache", "HIT");

    return new Response(cached.body, {
      status: cached.status,
      headers
    });
  }

  // Request fresh data only if not cached
  const apiUrl = new URL(
    "https://v3.football.api-sports.io/standings"
  );

  apiUrl.searchParams.set("league", league);
  apiUrl.searchParams.set("season", season);

  const response = await fetch(apiUrl.toString(), {
    headers: {
      "x-apisports-key": key
    }
  });

  const data = await response.json();

  // Do not cache API errors or rate limits
  if (!response.ok || (data.errors && Object.keys(data.errors).length)) {
    return Response.json(data, {
      status: response.status || 429
    });
  }

  const result = Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=3600",
      "X-Matchblast-Cache": "MISS"
    }
  });

  // Save successful results for one hour
  await cache.put(cacheKey, result.clone());

  return result;
}
