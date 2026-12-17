# Dream house planner

Design a future house together in real time: rooms, custom shapes, multiple floors, furniture, doors and windows, sample layouts, a 3D view, live cursors and chat.

- `index.html`: welcome page.
- `app.html`: the planner. Sign in with Google. Each plan has one owner; the owner shares edit or view-only invite links from **Share** and can remove people or turn links off.
- `example.json`: a read-only example house (no personal data).
- `database.rules.json`: Firebase Realtime Database security rules. Members-only reads, editor-only writes, invite-token joins, and field validation.

## Security notes

- The Firebase web config in `app.html` is public by design; access is enforced by `database.rules.json`.
- Every value read from the database is type-checked in the page before use, and a Content Security Policy restricts where scripts can load from and where data can be sent.
- After editing any inline script, re-run the CSP hash step so the policy matches.
