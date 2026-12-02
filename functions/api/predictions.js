const API_BASE = "https://v3.football.api-sports.io";
const TIMEZONE = "Africa/Kampala";
const CACHE_SECONDS = 21600;

// Limit the number of fixtures so the endpoint stays within common
// API-Football per-minute request limits: 1 fixtures call + up to 6 form calls.
const MAX_DAILY_PICKS = 3;

function reply(data, status = 200, cacheSeconds = 60) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": `public, max-age=${cacheSeconds}` }
  });
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || "");
}

function safeProviderDetails(data, response) {
  const errors = data?.errors;
  let detail = "";

  if (errors && Object.keys(errors).length) {
    detail = Object.entries(errors)
      .map(([name, value]) => `${name}: ${
        typeof value === "string" ? value : JSON.stringify(value)
      }`)
      .join("; ");
  } else {
    detail = data?.message || response.statusText || "Unknown provider error";
  }

  return String(detail).slice(0, 600);
}

async function api(path, key) {
  let response;

  try {
    response = await fetch(API_BASE + path, {
      headers: { "x-apisports-key": key }
    });
  } catch (error) {
    throw new Error(`Network request to API-Football failed: ${String(error?.message || error).slice(0, 300)}`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`API-Football returned HTTP ${response.status} with an unreadable response.`);
  }

  if (!response.ok || (data?.errors && Object.keys(data.errors).length)) {
    throw new Error(`API-Football HTTP ${response.status}: ${safeProviderDetails(data, response)}`);
  }

  return data.response || [];
}

function summarizeForm(fixtures, teamId) {
  const rows = fixtures
    .filter(f => ["FT", "AET", "PEN"].includes(f.fixture?.status?.short))
    .sort((a, b) => new Date(b.fixture.date) - new Date(a.fixture.date))
    .slice(0, 5);

  let points = 0, scored = 0, conceded = 0;
  let wins = 0, draws = 0, losses = 0, btts = 0;

  for (const match of rows) {
    const home = Number(match.teams?.home?.id) === Number(teamId);
    const gf = Number(home ? match.goals?.home : match.goals?.away);
    const ga = Number(home ? match.goals?.away : match.goals?.home);
    if (!Number.isFinite(gf) || !Number.isFinite(ga)) continue;

    scored += gf;
    conceded += ga;
    if (gf > 0 && ga > 0) btts++;

    if (gf > ga) { points += 3; wins++; }
    else if (gf === ga) { points++; draws++; }
    else losses++;
  }

  const played = wins + draws + losses;
  if (!played) return null;

  return {
    played, wins, draws, losses,
    pointsPerGame: points / played,
    goalsFor: scored / played,
    goalsAgainst: conceded / played,
    goalDifference: (scored - conceded) / played,
    bttsRate: btts / played
  };
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function analyze(home, away) {
  if (!home || !away) {
    return {
      market: "Insufficient data",
      selection: "No recommendation",
      score: null,
      explanation: "Recent completed-match data is unavailable for one or both teams. No statistical selection has been generated."
    };
  }

  const homeStrength = home.pointsPerGame * 0.55 +
    home.goalDifference * 0.22 +
    home.goalsFor * 0.08 -
    home.goalsAgainst * 0.10 + 0.25;

  const awayStrength = away.pointsPerGame * 0.55 +
    away.goalDifference * 0.22 +
    away.goalsFor * 0.08 -
    away.goalsAgainst * 0.10;

  const gap = homeStrength - awayStrength;
  const expectedGoals = (home.goalsFor + away.goalsFor +
    home.goalsAgainst + away.goalsAgainst) / 2;
  const bttsRate = (home.bttsRate + away.bttsRate) / 2;

  let market, selection, explanation, evidence;

  if (gap >= 0.55) {
    market = "Double Chance";
    selection = "Home or Draw (1X)";
    explanation = "The home team has the stronger recent points and goal-difference profile.";
    evidence = Math.abs(gap);
  } else if (gap <= -0.55) {
    market = "Double Chance";
    selection = "Away or Draw (X2)";
    explanation = "The away team has the stronger recent points and goal-difference profile.";
    evidence = Math.abs(gap);
  } else if (expectedGoals >= 2.75 && bttsRate >= 0.45) {
    market = "Goals";
    selection = "Over 1.5 Goals";
    explanation = "Recent scoring and conceding records point toward a relatively open goal profile.";
    evidence = expectedGoals - 2.2 + bttsRate;
  } else if (expectedGoals <= 2.05) {
    market = "Goals";
    selection = "Under 3.5 Goals";
    explanation = "Recent goals-for and goals-against averages indicate a comparatively low-scoring profile.";
    evidence = 2.6 - expectedGoals;
  } else if (bttsRate >= 0.6) {
    market = "Both Teams to Score";
    selection = "Yes";
    explanation = "Both teams have scored and conceded regularly in their recent completed matches.";
    evidence = bttsRate;
  } else {
    market = "Goals";
    selection = "Over 1.5 Goals";
    explanation = "The combined recent goals profile supports a cautious over-1.5 selection.";
    evidence = expectedGoals / 3;
  }

  const completeness = Math.min(home.played, away.played) / 5;
  const score = Math.round(clamp(52 + evidence * 8 + completeness * 8, 52, 78));

  return {
    market, selection, score, explanation,
    form: {
      home, away,
      recentGoalsAverage: Number(expectedGoals.toFixed(2)),
      recentBttsAverage: Number(bttsRate.toFixed(2)),
      pointsPerGameDifference: Number((home.pointsPerGame - away.pointsPerGame).toFixed(2))
    }
  };
}

export async function onRequest({ request, env }) {
  const key = env.APIFOOTBALL_KEY;
  if (!key) return reply({ error: "Football API key is not configured." }, 503, 0);

  const url = new URL(request.url);
  const date = url.searchParams.get("date");
  if (!validDate(date)) {
    return reply({ error: "Provide a date in YYYY-MM-DD format." }, 400, 0);
  }

  const cache = caches.default;
  const cacheKey = new Request(url.origin + "/api/predictions?date=" + date);

  try {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch (e) {}

  try {
    const fixtures = await api(
      "/fixtures?date=" + encodeURIComponent(date) +
      "&timezone=" + encodeURIComponent(TIMEZONE),
      key
    );

    const completed = ["FT", "AET", "PEN"];
    const upcoming = fixtures
      .filter(f => f.fixture?.date && !completed.includes(f.fixture?.status?.short))
      .sort((a, b) => new Date(a.fixture.date) - new Date(b.fixture.date))
      .slice(0, MAX_DAILY_PICKS);

    const teamIds = [...new Set(upcoming.flatMap(f => [
      f.teams?.home?.id, f.teams?.away?.id
    ]).filter(Boolean).map(Number))];

    // Sequential calls prevent a burst of simultaneous requests to API-Football.
    const forms = new Map();
    const diagnostics = [];

    for (const id of teamIds) {
      try {
        const recent = await api(
          "/fixtures?team=" + id + "&last=5&status=FT&timezone=" +
          encodeURIComponent(TIMEZONE),
          key
        );
        forms.set(id, summarizeForm(recent, id));
      } catch (error) {
        forms.set(id, null);
        diagnostics.push(`Team ${id}: ${String(error?.message || error).slice(0, 300)}`);
      }
    }

    const picks = upcoming.map(fixture => ({
      fixture,
      analysis: analyze(
        forms.get(Number(fixture.teams?.home?.id)),
        forms.get(Number(fixture.teams?.away?.id))
      )
    }));

    const result = {
      date,
      timezone: TIMEZONE,
      generatedAt: new Date().toISOString(),
      source: "API-Football recent fixtures",
      methodology: "Last five completed matches per team; points per game, goal difference, goals scored/conceded and both-teams-to-score frequency.",
      note: `Showing up to ${MAX_DAILY_PICKS} upcoming matches to stay within the provider's request limit.`,
      picks,
      ...(diagnostics.length ? { diagnostics: diagnostics.slice(0, 8) } : {})
    };

    try {
      await cache.put(cacheKey, Response.json(result, {
        headers: { "Cache-Control": "public, max-age=" + CACHE_SECONDS }
      }));
    } catch (e) {}

    return reply(result, 200, 300);
  } catch (error) {
    return reply({
      error: "Unable to build statistical predictions right now.",
      detail: String(error?.message || error).slice(0, 700),
      advice: "Wait at least one minute before retrying. The provider has temporarily rate-limited this API key."
    }, 503, 0);
  }
}
