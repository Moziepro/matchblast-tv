export async function onRequest(context) {
  const { request, env } = context;

  const fixtureId = new URL(request.url).searchParams.get("id");

  if (!fixtureId || !/^\d+$/.test(fixtureId)) {
    return Response.json(
      { error: "Invalid match ID" },
      { status: 400 }
    );
  }

  if (!env.APIFOOTBALL_KEY) {
    return Response.json(
      { error: "API key is not configured" },
      { status: 500 }
    );
  }

  const cache = caches.default;
  const cacheKey = new Request(
    new URL("/api/match?id=" + fixtureId, request.url)
  );

  const cached = await cache.match(cacheKey);

  if (cached) {
    return cached;
  }

  const headers = {
    "x-apisports-key": env.APIFOOTBALL_KEY
  };

  const base = "https://v3.football.api-sports.io";

  try {
    const [fixtureRes, eventsRes, statsRes, lineupRes] =
      await Promise.all([
        fetch(
          base + "/fixtures?id=" + fixtureId +
          "&timezone=Africa%2FKampala",
          { headers }
        ),

        fetch(
          base + "/fixtures/events?fixture=" + fixtureId,
          { headers }
        ),

        fetch(
          base + "/fixtures/statistics?fixture=" + fixtureId,
          { headers }
        ),

        fetch(
          base + "/fixtures/lineups?fixture=" + fixtureId,
          { headers }
        )
      ]);

    const [fixture, events, statistics, lineups] =
      await Promise.all([
        fixtureRes.json(),
        eventsRes.json(),
        statsRes.json(),
        lineupRes.json()
      ]);

    const errors = [
      fixture,
      events,
      statistics,
      lineups
    ].filter(d => d.errors && Object.keys(d.errors).length);

    if (errors.length) {
      return Response.json({
        error: "Football API request failed",
        details: errors
      }, { status: 502 });
    }

    const result = {
      fixture: fixture.response?.[0] || null,
      events: events.response || [],
      statistics: statistics.response || [],
      lineups: lineups.response || []
    };

    const response = Response.json(result, {
      headers: {
        "Cache-Control": "public, max-age=60"
      }
    });

    await cache.put(cacheKey, response.clone());

    return response;

  } catch (error) {
    return Response.json({
      error: error.message || "Unable to load match details"
    }, { status: 500 });
  }
}
