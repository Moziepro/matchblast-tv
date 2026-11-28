export async function onRequest(context) {
  const key = context.env.APIFOOTBALL_KEY;
  const kv = context.env.CHANNELS_KV;

  if (!key) {
    return Response.json(
      { error: "API key not configured" },
      { status: 503 }
    );
  }

  const url = new URL(context.request.url);
  const date = url.searchParams.get("date");

  if (!date) {
    return Response.json(
      { error: "Date is required" },
      { status: 400 }
    );
  }

  const cacheKey = "fixtures:" + date;
  const staleKey = "fixtures:stale:" + date;

  // 1. Check cache first
  if (kv) {
    const cached = await kv.get(cacheKey);

    if (cached) {
      return new Response(cached, {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=60",
          "X-Fixtures-Cache": "HIT"
        }
      });
    }
  }

  // 2. Fetch from football API only when cache expires
  const apiUrl = new URL(
    "https://v3.football.api-sports.io/fixtures"
  );

  apiUrl.searchParams.set("date", date);
  apiUrl.searchParams.set("timezone", "Africa/Kampala");

  try {
    const response = await fetch(apiUrl, {
      headers: {
        "x-apisports-key": key
      }
    });

    const data = await response.json();
    const result = JSON.stringify(data);

    // 3. Save successful results
    if (
      response.ok &&
      (!data.errors || Object.keys(data.errors).length === 0)
    ) {
      if (kv) {
        await kv.put(cacheKey, result, {
          expirationTtl: 120
        });

        await kv.put(staleKey, result, {
          expirationTtl: 86400
        });
      }

      return new Response(result, {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=60",
          "X-Fixtures-Cache": "MISS"
        }
      });
    }

    // 4. If API is rate limited, use previous saved scores
    if (kv) {
      const stale = await kv.get(staleKey);

      if (stale) {
        return new Response(stale, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=60",
            "X-Fixtures-Cache": "STALE"
          }
        });
      }
    }

    return Response.json(data, {
      status: response.status || 503
    });

  } catch (error) {

    // 5. If network fails, try old scores
    if (kv) {
      const stale = await kv.get(staleKey);

      if (stale) {
        return new Response(stale, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=60",
            "X-Fixtures-Cache": "STALE"
          }
        });
      }
    }

    return Response.json(
      { error: "Football scores temporarily unavailable" },
      { status: 503 }
    );
  }
}
