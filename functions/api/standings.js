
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
  const season = url.searchParams.get("season") || "2026";

  if (!league) {
    return Response.json(
      { error: "League ID is required" },
      { status: 400 }
    );
  }

  const apiUrl = new URL(
    "https://v3.football.api-sports.io/standings"
  );

  apiUrl.searchParams.set("league", league);
  apiUrl.searchParams.set("season", season);

  const response = await fetch(apiUrl.toString(), {
    headers: {
      "x-apisports-key": key
    },
    cf: {
      cacheTtl: 3600,
      cacheEverything: true
    }
  });

  const data = await response.json();

  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=3600"
    }
  });
}
