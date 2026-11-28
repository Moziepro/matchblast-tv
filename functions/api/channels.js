
const DEFAULT_CHANNELS = [
  { id: 1, name: "MATCHBLAST 1", title: "Main Event", url: "", enabled: false },
  { id: 2, name: "MATCHBLAST 2", title: "Premier League", url: "", enabled: false },
  { id: 3, name: "MATCHBLAST 3", title: "Champions League", url: "", enabled: false },
  { id: 4, name: "MATCHBLAST 4", title: "La Liga", url: "", enabled: false },
  { id: 5, name: "MATCHBLAST 5", title: "Serie A", url: "", enabled: false },
  { id: 6, name: "MATCHBLAST 6", title: "Bundesliga", url: "", enabled: false },
  { id: 7, name: "MATCHBLAST 7", title: "African Football", url: "", enabled: false },
  { id: 8, name: "MATCHBLAST 8", title: "Uganda Football", url: "", enabled: false },
  { id: 9, name: "MATCHBLAST 9", title: "Other Matches", url: "", enabled: false },
  { id: 10, name: "MATCHBLAST 10", title: "Special Events", url: "", enabled: false }
];

export async function onRequest({ request, env }) {
  const kv = env.CHANNELS_KV;

  if (!kv) {
    return Response.json(
      { error: "CHANNELS_KV binding is missing." },
      { status: 500 }
    );
  }

  if (request.method === "GET") {
    const saved = await kv.get("channels", "json");

    return Response.json(saved || DEFAULT_CHANNELS, {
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

  const password = env.CHANNEL_ADMIN_PASSWORD;

  if (!password) {
    return Response.json(
      { error: "Admin password is not configured." },
      { status: 500 }
    );
  }

  const authorization = request.headers.get("Authorization") || "";
  const expected = "Bearer " + password;

  if (authorization !== expected) {
    return Response.json(
      { error: "Unauthorized. Incorrect admin password." },
      { status: 401 }
    );
  }
  if (request.headers.get("X-Admin-Action") === "login") {
  return Response.json({
    success: true,
    message: "Admin authentication successful"
  });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON." },
      { status: 400 }
    );
  }

  if (!Array.isArray(body) || body.length !== 10) {
    return Response.json(
      { error: "Exactly 10 channels are required." },
      { status: 400 }
    );
  }

  const channels = [];

  for (let i = 0; i < 10; i++) {
    const channel = body[i];

    if (!channel || typeof channel !== "object") {
      return Response.json(
        { error: "Invalid channel data." },
        { status: 400 }
      );
    }

    let url = String(channel.url || "").trim();

    if (url !== "") {
      try {
        const parsed = new URL(url);

        if (parsed.protocol !== "https:") {
          return Response.json(
            { error: "Channel URLs must use HTTPS." },
            { status: 400 }
          );
        }
      } catch {
        return Response.json(
          { error: "Invalid stream URL on channel " + (i + 1) },
          { status: 400 }
        );
      }
    }

    channels.push({
      id: i + 1,
      name: String(channel.name || "").trim().slice(0, 60),
      title: String(channel.title || "").trim().slice(0, 100),
      url,
      enabled: channel.enabled === true
    });
  }

  await kv.put("channels", JSON.stringify(channels));

  return Response.json({
    success: true,
    message: "Channels saved successfully!",
    channels
  });
}
