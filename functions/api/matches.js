
const DEFAULT_MATCHES = [];

export async function onRequest({ request, env }) {
  const kv = env.CHANNELS_KV;

  if (!kv) {
    return Response.json(
      { error: "CHANNELS_KV binding is missing." },
      { status: 500 }
    );
  }

  // PUBLIC: retrieve matches
  if (request.method === "GET") {
    const matches = await kv.get("matches", "json");

    return Response.json(matches || DEFAULT_MATCHES, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  }

  if (request.method !== "POST") {
    return Response.json(
      { error: "Method not allowed" },
      { status: 405 }
    );
  }

  // ADMIN AUTHENTICATION
  const password = env.CHANNEL_ADMIN_PASSWORD;
  const authorization = request.headers.get("Authorization") || "";

  if (!password || authorization !== "Bearer " + password) {
    return Response.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON" },
      { status: 400 }
    );
  }

  if (!Array.isArray(body)) {
    return Response.json(
      { error: "Matches must be an array." },
      { status: 400 }
    );
  }

  const matches = [];

  for (const match of body) {
    if (!match || typeof match !== "object") {
      return Response.json(
        { error: "Invalid match data." },
        { status: 400 }
      );
    }

    const home = String(match.home || "").trim();
    const away = String(match.away || "").trim();
    const url = String(match.url || "").trim();

    if (!home || !away) {
      return Response.json(
        { error: "Home and away team names are required." },
        { status: 400 }
      );
    }

    if (url) {
      try {
        const parsed = new URL(url);

        if (parsed.protocol !== "https:") {
          return Response.json(
            { error: "Stream links must use HTTPS." },
            { status: 400 }
          );
        }
      } catch {
        return Response.json(
          { error: "Invalid stream URL for " + home + " vs " + away },
          { status: 400 }
        );
      }
    }

    matches.push({
      id: String(match.id || crypto.randomUUID()),
      league: String(match.league || "").trim().slice(0, 100),
      home: home.slice(0, 100),
      away: away.slice(0, 100),
      datetime: String(match.datetime || ""),
      status: String(match.status || "upcoming"),
      url,
      enabled: match.enabled !== false
    });
  }

  await kv.put("matches", JSON.stringify(matches));

  return Response.json({
    success: true,
    message: "Matches saved successfully!",
    matches
  });
}
