## ADDED Requirements

### Requirement: Central keeps an ordered cluster announcement feed
Central SHALL store cluster announcements in an embedded SQLite file in its local state directory. It SHALL NOT store them in any Project's files. Each announcement SHALL have:
- an integer `id`, assigned in increasing order and never reused, even after a delete;
- a `title` (1–120 characters);
- a Markdown `body` (at most 8 KiB);
- a `kind`, one of `maintenance`, `incident`, `release` or `notice`;
- the posting account's `author` username;
- `created_at`, and `updated_at` once edited, both ISO 8601 with central's local offset.

Lists SHALL be ordered newest first.

#### Scenario: Ids keep increasing after a delete
- **GIVEN** announcements 1, 2 and 3, of which 3 is deleted
- **WHEN** the super admin posts a new announcement
- **THEN** it gets id 4

### Requirement: Only cluster users read announcements
Every announcement page and API route SHALL require `access_clusters`. Other accounts SHALL get `403`. Anonymous requests SHALL get a redirect to login for pages and `401` for API routes. Navigation SHALL show announcement entries only to identities holding `access_clusters`.

#### Scenario: User account is refused
- **WHEN** a `user` account requests `GET /api/announcements` or opens `/manage/announcements`
- **THEN** the response is `403`, and its sidebar shows no Announcements entry

### Requirement: Only the super admin posts, edits and deletes
`POST /api/announcements`, `PATCH /api/announcements/<id>` and `DELETE /api/announcements/<id>` SHALL require `post_announcements`. They SHALL validate the fields above and answer `400` naming the field on invalid input. An edit SHALL keep the id and set `updated_at`. It SHALL NOT make the announcement unread again. A delete SHALL remove the announcement from every view. A missing id SHALL answer `404`.

#### Scenario: Post after a restart
- **WHEN** the super admin posts `{title: "Node core restarted on cluster-a", kind: maintenance, body: "…reason…"}`
- **THEN** the response carries the new id and `created_at`, and every other reader sees it as unread

### Requirement: Each reader has its own read cursor
Central SHALL keep, per reader, the highest announcement id that reader has marked seen. The reader SHALL be the API token for a Bearer request and the account for any other request. A reader's cursor SHALL start at the newest announcement that exists when the reader is first seen, so a newly logged-in device does not replay history. `GET /api/announcements/unread` SHALL return the announcements above the cursor, oldest first, without moving the cursor. `POST /api/announcements/seen {through}` SHALL raise the cursor to `through` and SHALL never lower it. `GET /api/announcements` (optional `after`, `since`, `limit`) SHALL NOT move any cursor. A token's cursor SHALL belong to that token as issued and SHALL never apply to a token issued later, even one that reuses its row id.

#### Scenario: Two devices of one account
- **GIVEN** admin `ada` holds tokens `laptop` and `cluster-agent`, both with cursors at 7
- **WHEN** announcements 8 and 9 are posted and `laptop` marks seen through 9
- **THEN** `laptop` has no unread announcements, and `cluster-agent` still has 8 and 9

#### Scenario: First use starts at the present
- **WHEN** a token created after announcements 1–9 asks for unread announcements for the first time
- **THEN** it receives none, and announcement 10 is unread once it is posted

### Requirement: The website shows announcements with an unread badge
The admin area SHALL have an Announcements section at `/manage/announcements`, listed after Clusters. It SHALL list announcements newest first with kind, author and times, and render the body as Markdown. The sidebar footer SHALL show an Announcements entry below Clusters, badged with the account's unread count when that count is above zero. Opening the page SHALL mark the newest shown announcement seen for the account. With `post_announcements`, the page SHALL offer posting, editing and deleting through dialogs.

#### Scenario: Badge clears on visit
- **GIVEN** an admin with two unread announcements
- **WHEN** it opens `/manage/announcements`
- **THEN** both are listed, and the sidebar badge disappears

### Requirement: The CLI fetches what is new since its last fetch
`memon news` SHALL print the unread announcements for its credential, oldest first, and then mark seen through the last one printed. Each announcement SHALL be printed with its id, time, kind, title and body. When there is nothing new, it SHALL print one line saying so and exit 0. `--peek` SHALL print without marking seen. `--json` SHALL print the same records as JSON.

#### Scenario: Agent catches up at session start
- **GIVEN** announcements 8 and 9 were posted since this credential last ran `memon news`
- **WHEN** an agent runs `memon news`
- **THEN** it prints 8 then 9, and a second `memon news` prints that there is nothing new

#### Scenario: Peek leaves the cursor
- **WHEN** an agent runs `memon news --peek` and then `memon news`
- **THEN** both print the same unread announcements

### Requirement: The CLI lists history and posts announcements
`memon news --all` SHALL list announcements newest first. `memon news --since <ISO time>` SHALL list those created after that time. `--limit <n>` SHALL bound both, and neither SHALL mark anything seen. `memon news post --title <t> --kind <k>` SHALL read the body from standard input and print the new id. `memon news edit <id> [--title] [--kind]` SHALL read a new body from standard input when one is piped. `memon news delete <id>` SHALL delete the announcement. These commands SHALL use the central credentials of the other central-facing commands. A refused request SHALL exit with `FORBIDDEN`.

#### Scenario: Admin cannot post from the CLI
- **WHEN** an admin's token runs `memon news post --title x --kind notice`
- **THEN** the command exits with `FORBIDDEN` and nothing is stored
