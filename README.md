# MATCHBLAST TV starter
Brand: MATCHBLAST TV
Slogan: Feel Every Match.

This is a responsive static starter homepage. Match cards and fixture data are demo placeholders; no broadcast stream is included.

## Deploy using Cloudflare Pages (Android-friendly)
1. Create a new GitHub repository named `matchblast-tv` (public or private).
2. Upload `index.html` to the repository root.
3. In Cloudflare, open Workers & Pages → Create → Pages → Connect to Git.
4. Select the `matchblast-tv` repository and branch `main`.
5. Framework preset: None. Build command: leave blank. Build output directory: `/`.
6. Deploy. Cloudflare will provide a `*.pages.dev` website URL.

## Next build stages
- Connect a football fixtures/live-score API.
- Add an admin dashboard and Supabase storage/database.
- Add an HLS player for streams that you own or have permission to embed.
- Add PWA install support, notifications, and match bookmarks.
