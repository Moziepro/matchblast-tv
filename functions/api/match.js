export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const fixtureId = url.searchParams.get("id");

  if (!fixtureId || !/^\d+$/.test(fixtureId)) {
    return Response.json(
      { error: "Invalid match ID" },
      { status: 400 }
    );
  }

  if (!env.APIFOOTBALL_KEY) {
    return Response.json(
      { error: "API key is missing" },
      { status: 500 }
    );
  }

  const cache = caches.default;
  const base = "https://v3.football.api-sports.io";

  const cacheKey = new Request(
    url.origin + "/api/match-v2?id=" + fixtureId
  );

  try {
    const cached = await cache.match(cacheKey);

    if (cached) {
      return cached;
    }
  } catch (e) {}

  const headers = {
    "x-apisports-key": env.APIFOOTBALL_KEY
  };

  try {
    // Request fixture information: one API call
    const fixtureResponse = await fetch(
      base + "/fixtures?id=" + fixtureId +
      "&timezone=Africa%2FKampala",
      { headers }
    );

    const fixtureData = await fixtureResponse.json();

    if (fixtureData.errors &&
        Object.keys(fixtureData.errors).length) {
      return Response.json({
        error: "Football API error",
        details: fixtureData.errors
      }, { status: 502 });
    }

    const fixture = fixtureData.response?.[0];

    if (!fixture) {
      return Response.json({
        error: "Match not found"
      }, { status: 404 });
    }

    const matchStatus = fixture.fixture.status.short;

    const finished = [
      "FT", "AET", "PEN"
    ].includes(matchStatus);

    const live = [
      "1H", "2H", "HT", "ET", "BT", "P", "LIVE"
    ].includes(matchStatus);

    let events = [];
    let eventsError = null;

    // Only fetch events for live or completed matches
    if (live || finished) {
      try {
        const eventsResponse = await fetch(
          base + "/fixtures/events?fixture=" + fixtureId,
          { headers }
        );

        const eventsData = await eventsResponse.json();

        if (
          eventsData.errors &&
          Object.keys(eventsData.errors).length
        ) {
          eventsError = "Events temporarily unavailable";
        } else {
          events = eventsData.response || [];
        }

      } catch (e) {
        eventsError = "Unable to load match events";
      }
    }

    const result = {
      fixture,
      events,
      statistics: [],
      lineups: [],
      eventsError,
      message: "Match Centre"
    };

    const response = Response.json(result, {
      headers: {
        "Cache-Control": "public, max-age=60"
      }
    });

    // Cache match details
    let cacheSeconds = 300;

    if (live) cacheSeconds = 30;
    if (finished) cacheSeconds = 3600;

    try {
      const cacheResponse = Response.json(result, {
        headers: {
          "Cache-Control":
            "public, max-age=" + cacheSeconds
        }
      });

      await cache.put(cacheKey, cacheResponse);
    } catch (e) {}

    return response;

  } catch (error) {
    return Response.json({
      error: error.message || "Match Centre unavailable"
    }, { status: 500 });
  }
}
