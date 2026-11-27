export async function onRequest(context) {
  const key = context.env.APIFOOTBALL_KEY;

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

  const apiUrl = new URL(
    "https://v3.football.api-sports.io/fixtures"
  );

  apiUrl.searchParams.set("date", date);
  apiUrl.searchParams.set("timezone", "Africa/Kampala");

  const response = await fetch(apiUrl, {
    headers: {
      "x-apisports-key": key
    }
  });

  const data = await response.json();

  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=30"
    }
  });
}
