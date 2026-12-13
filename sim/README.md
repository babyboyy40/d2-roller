# Build loop simulator (offline)

Plays a fight hundreds of times with random kills and procs, then counts how often each ability comes back.
It never runs inside the roller page. It writes small result tables to `sim/out/` that the roller can read later.

Run it (needs Node.js 18 or newer, nothing to install):

    node sim/sim.mjs

What's in here:
- `data/stat-curves.json`: how stats change cooldowns and energy gains (Clarity Character-Stats v2, unreleased).
- `data/strand-pieces.json`: every number used for Strand pieces, each tagged with its source. Anything tagged GUESS needs an in-game check.
- `data/scenarios.json`: preset fights (dense adds, mixed room, boss DPS). All guesses, tuned after in-game checks.
- `out/strand-threadling.json`: latest results.

Data credit: [Clarity](https://d2clarity.com) community research ([Discord](https://d2clarity.com/discord)). Free for personal use and apps under 150 users with this credit.
