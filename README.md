# Last Floor Down

[Play the game](https://last-floor-down.vercel.app/) · [Open today's shift](https://last-floor-down.vercel.app/?daily=1)

Ride down 50 floors in Mumbai, Kolkata or Gurugram. Wait for survivors to cross the threshold, then press **CLOSE**, Space or Enter. Bring at least 10 of 15 people to the ground to clear a campaign stage. Escape pauses or resumes the shift.

The daily shift changes at midnight in India. Friends who open a daily result link get the same floor plan and encounter schedule, even after midnight. Daily records are separate from campaign progress. Visual variations and atmospheric effects can differ between runs.

## Development

Use Node 22 or later. Run `npm ci`, `npm run dev`, `npm test` and `npm run build`. Vite serves the game locally. Audience reporting only runs on the production hostname.

For visual comparisons, use a fresh browser profile, the same resolution, and matching stop conditions. In a development build, `window.__lfd` exposes the run, actors, and renderer. Set `window.__hold = true` and use `__lfd.step(seconds)` for fixed steps. Allow asynchronous floor loads to finish before advancing. Compare unlabelled frames in randomized order with an independent reviewer. Recheck door readability, foot contact, occlusion and response time after each change.

## Owner dashboard

The private dashboard uses a local access link. Keep it outside the repository. The server requires a private Vercel Blob store connected through `BLOB_READ_WRITE_TOKEN` and a production `STATS_KEY_HASH` containing the SHA-256 hex digest of a random key. To rotate access, replace that digest, redeploy and open `/stats.html#<new-key>`. The page clears the fragment and sends the key in the authorization header.

- **Visitors** and **players** count the first recorded page load and shift start per browser storage profile. A reload adds a view and a retry adds a run. A visitor who returns on another day counts as a new player on the day they first play.
- **Shared views** and **shared runs** are subsets attributed to result links. Campaign progress and best scores stay on the device.
- The dashboard stores totals and daily counts in India time. It receives no player names or persistent browser IDs. Storage restrictions, cleared browser data, blockers, automated traffic, and network failures affect the estimates. The counters are unsuitable for billing or prize verification.
- The storage adapter retries concurrent writes against an ETag. Monitor failed writes and Blob usage as traffic grows. Sustained high write volume calls for atomic counters in a database.
