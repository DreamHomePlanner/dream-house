# Dream house planner

Design a future house together in real time: rooms, custom shapes, multiple floors, furniture, doors and windows, sample layouts, a 3D view, live cursors and chat.

- `index.html`: welcome page.
- `app.html`: the planner. Sign in with Google. Each plan has one owner; the owner shares edit or view-only invite links from **Share** and can remove people or turn links off.
- `example.json`: a read-only example house (no personal data).
- `budget.js`: the build budget. Measures the drawing (floor area by room type and flooring, walls, roof, doors, windows, fixtures) and prices every part of the build for the chosen ZIP code.
- `data/costs.json`: base national prices for each budget line, with sources. Edit prices here.
- `data/prices.json`, `data/regions.json`, `data/zip/`: material price indexes, trade wages, local price levels and the ZIP code lookup. Updated automatically.
- `tools/update_data.py` and `.github/workflows/update-prices.yml`: the monthly update job.
- `database.rules.json`: Firebase Realtime Database security rules. Members-only reads, editor-only writes, invite-token joins, and field validation.

## Security notes

- The Firebase web config in `app.html` is public by design; access is enforced by `database.rules.json`.
- Every value read from the database is type-checked in the page before use, and a Content Security Policy restricts where scripts can load from and where data can be sent.
- After editing any inline script, re-run the CSP hash step so the policy matches.

## Price data

On the 16th of each month a GitHub Actions job pulls free, public-domain U.S. government data and commits the results to `data/`:

- BLS Producer Price Index: material price trends (lumber, plywood, steel, concrete, drywall, insulation, roofing, copper wire, plumbing fixtures, appliances and more).
- BLS Occupational Employment and Wage Statistics: median wages for each building trade by state and by metro or rural area.
- BEA Regional Price Parities: local price level by state and metro area.
- Census ZCTA-to-county and BLS area definitions: the ZIP code lookup.

Each source is checked before it is saved; if one fails, the previous month's data is kept and the reason is written to `data/update-log.json`. Run it by hand from the Actions tab with **Run workflow**. An optional free BLS API key (repository secret `BLS_API_KEY`) raises the BLS daily request limit.

Base prices are calibrated to NAHB's *Cost of Constructing a Home 2024* survey and 2026 national cost guides. The budget is a planning estimate, not a bid.
