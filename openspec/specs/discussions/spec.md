# discussions Specification

## Purpose
Provide file-backed research questions, owner feedback and agent acknowledgements with stable identities, rich context and a traceable decision history.

Implementation contract approved with the selected defaults in design.md.

## Requirements

### Requirement: Discussions are portable document bundles
A discussion SHALL use `docs/discussions/D<NNNN>-<slug>/README.md`, optional relative assets and one append-only `responses.jsonl`. Frontmatter SHALL contain title, discussion status and optional ordered categories. IDs SHALL be unique in the Project; creation SHALL allocate the next available padded ID without overwriting an existing bundle.

#### Scenario: Create a discussion
- **WHEN** an agent creates a discussion in a declared project
- **THEN** its bundle contains a titled README with status DRAFT and appears in the source catalog without entering user-facing discussion views

### Requirement: Discussions have an explicit preparation and closure lifecycle
Discussion status SHALL be DRAFT, OPEN or CLOSED, independent of question status. DRAFT SHALL mean agent preparation before user publication. OPEN SHALL admit user discussion. CLOSED SHALL retain readable history, including unfinished questions. Age, content changes and completion counts SHALL NOT assign stale/current or automatically change lifecycle. Explicit reopening SHALL preserve history.

#### Scenario: Agent prepares a draft
- **WHEN** a discussion is DRAFT while its agent is still preparing questions
- **THEN** agent CLI reads can inspect it while ordinary user-facing lists, waiting-for-you and share reads exclude its draft content and assets

#### Scenario: Close with unresolved questions
- **WHEN** a discussion is explicitly set to CLOSED while some questions are unanswered or deferred
- **THEN** the discussion remains CLOSED, the unresolved state and history remain readable, and closing acknowledges no feedback or question automatically

#### Scenario: Old discussion remains open
- **WHEN** an OPEN discussion has received no edits or answers for a long time
- **THEN** it remains OPEN with no stale label or automatic closure

#### Scenario: Reopen prior discussion
- **WHEN** a CLOSED discussion is explicitly changed to OPEN
- **THEN** its existing question identities, answers and unresolved work remain intact

### Requirement: Owner can close and reopen published discussions
The owner SHALL be able to change OPEN to CLOSED or CLOSED to OPEN from the browser under optimistic mtime-and-hash locking. Only status and affected catalog status/mtime SHALL change. DRAFT publication SHALL remain agent-authored. Closed unresolved questions SHALL remain intact; viewers SHALL NOT change lifecycle.

#### Scenario: Close from the discussion header
- **WHEN** the owner closes an OPEN discussion
- **THEN** its status and catalog become CLOSED, response controls disappear and all question/history bytes remain intact

### Requirement: User and agent define question categories freely
Question categories SHALL be free-form names chosen by the user and agent. Memon SHALL support grouping and filtering by those names without a built-in taxonomy or automatic assignment from type/status. Optional frontmatter categories SHALL define display order; undeclared categories SHALL still render afterward. Recategorization SHALL preserve question identity and history.

#### Scenario: Use a newly agreed category
- **WHEN** the user and agent place questions in a category absent from the frontmatter order
- **THEN** the category appears after ordered categories and its questions remain accessible through grouping and filters

#### Scenario: Move a question between categories
- **WHEN** an agent changes the category under the same stable question ID
- **THEN** the question moves to the chosen group and keeps its existing response thread

### Requirement: Question headings define exact source sections
A heading SHALL start a question when its first following block is a fenced `question` block. Its title SHALL be the heading text; its section SHALL end at the next same-or-higher heading. Nested subsections and fenced examples SHALL remain part of the body. Question IDs SHALL match `^[A-Z0-9][A-Z0-9-]{0,63}$`, be unique within the discussion and anchor as `#<ID>`.

#### Scenario: Nested prose
- **WHEN** a question description contains a lower-level heading and an example question fence
- **THEN** the subsection remains in that question and the example does not create an additional question

### Requirement: Question metadata has typed interactions
Types SHALL be `choice`, `multi`, `confirm` or `text`; category SHALL be a string. Options SHALL have unique IDs, labels and optional Markdown details. Optional preferences SHALL match the type and declared options. Stored status SHALL be OPEN, DECIDED, DEFERRED or DROPPED. DECIDED SHALL require a decision; rationale SHALL be optional. Only agents SHALL edit stored metadata.

#### Scenario: Invalid metadata
- **WHEN** a question has an invalid type, missing or duplicate ID, invalid preference or malformed YAML
- **THEN** refresh and show report its source line and the website renders an error card without silently hiding the section

### Requirement: Response history is append-only and typed
Owner responses SHALL carry a unique ID, question ID, local-offset timestamp, owner attribution, a section SHA-256 snapshot and a typed answer or nonempty comment. Agent acknowledgements SHALL reference a captured response ID. Agent replies SHALL identify their question. Events SHALL remain in append order; malformed lines SHALL be reported with line numbers rather than discarded silently.

#### Scenario: Follow-up feedback
- **WHEN** an owner answers a question twice and an agent replies
- **THEN** both answers and the reply remain visible in that question's history

### Requirement: Question status reflects unacknowledged and revised responses
Revision validity SHALL compare title, type, options, preference and description with the latest owner response. Category, status, decision and rationale changes SHALL NOT invalidate an answer. A validity difference SHALL display REVISED; otherwise pending feedback SHALL display ANSWERED, otherwise stored status. Exact section hashes SHALL remain separate for concurrency and history. An older response's ack SHALL NOT acknowledge newer feedback.

#### Scenario: Resolving feedback does not revise itself
- **WHEN** an agent resolves the latest response, writes DECIDED metadata and acknowledges the captured response
- **THEN** the question displays DECIDED until its section changes again or new feedback arrives

#### Scenario: Section revised after feedback
- **WHEN** the heading, options or description changes after the owner responds
- **THEN** the question displays REVISED and allows the owner to confirm the current version

#### Scenario: Concurrent new response
- **WHEN** an owner submits new feedback after an agent captures the responses to resolve
- **THEN** the new response remains unacknowledged and visible to pending-agent readers

### Requirement: Responses retain an honest revision comparison
The website SHALL offer the response's original section and current section when they differ. It SHALL locate matching section bytes in Git history first, and otherwise use a response's bounded section copy. When original bytes are unavailable or truncated it SHALL say so, without inventing a complete diff.

#### Scenario: Uncommitted question
- **WHEN** an owner answers a section that has no matching Git revision
- **THEN** the response stores a bounded fallback and later revision comparison labels any incomplete original

### Requirement: Catalogs power browser inventories
Refresh SHALL publish `.memon/index/discussions.json` with portable identities, titles, discussion lifecycle, category/question summaries and diagnostics. Browser lists and detail lookup SHALL read the catalog without recursive discovery. Missing, malformed, duplicate or escaping registrations SHALL return a repair error. A response append SHALL immediately update detail and pending-owner views without agent refresh.

#### Scenario: Missing inventory
- **WHEN** a declared Project has no discussion catalog
- **THEN** the page asks for source-side refresh rather than claiming there are no discussions

### Requirement: Agents can read and act on feedback through the CLI
The CLI SHALL provide discussion create/list/show/pending/resolve/reply/decisions. Show SHALL expose parsed questions, diagnostics, stored and derived states, and history in JSON by default. Resolve SHALL accept `D0001/<ID>`, rewrite only the target fence fields under mtime-and-hash locking, then append acknowledgements for captured unacknowledged responses. Failures between those writes SHALL be recoverable and reported honestly.

#### Scenario: Resolve without damaging prose
- **WHEN** an agent resolves a question as DECIDED with a decision and note
- **THEN** bytes outside its metadata fence remain identical and captured responses receive agent acknowledgements

#### Scenario: Conflicting edit
- **WHEN** the README changes after the agent reads it for resolve
- **THEN** resolution exits 9 and does not overwrite the concurrent edit

### Requirement: Browser cards preserve rich context in one column
Each question SHALL render one card in source order containing metadata, rich Markdown description, options and preference, answer controls and history. Description rendering SHALL support existing components, relative assets and trusted embedded HTML. Prose between questions SHALL render outside cards. DECIDED cards SHALL fold descriptions and show decision/rationale; REVISED cards SHALL expose a revision banner and comparison.

#### Scenario: Render research evidence
- **WHEN** a question includes a table, image and datatable or embed component
- **THEN** they render within its description using the discussion README's asset context

#### Scenario: Compact layout composes shadcn primitives
- **WHEN** a reader opens the Discussions list or a discussion page on desktop or a 390px viewport
- **THEN** list views, filters, notices, choice controls and question cards use the existing shadcn primitives (Tabs, ToggleGroup, Item, Alert, RadioGroup, Card, Collapsible, Empty) with compact spacing, without forked primitives or hand-rolled radio, chip or banner markup

### Requirement: Overview and project views expose actionable questions
A discussion overview SHALL group questions by free-form category, filter by question status and jump to stable anchors while updating the URL. Project browsing SHALL default to OPEN discussions and provide CLOSED history filtering. Waiting-for-you SHALL include only OPEN and REVISED questions whose discussion is OPEN. A decision log SHALL retain published DECIDED questions and rationale.

#### Scenario: Navigate to a question
- **WHEN** a reader chooses a question in the overview
- **THEN** the card is reached and the URL contains its uppercase ID anchor

#### Scenario: Finished browsing excludes unpublished and closed work
- **WHEN** a reader opens waiting-for-you
- **THEN** no question from a DRAFT or CLOSED discussion appears, even if that question itself is OPEN

### Requirement: Discussions have a distinct visual identity
The Discussions sidebar entry and list heading SHALL use a paired-message icon distinct from the Reports document icon. The adjacent text SHALL remain the accessible label.

#### Scenario: Distinguish discussions from reports
- **WHEN** a reader scans the Project sidebar or opens the Discussions list
- **THEN** Discussions uses the same paired-message icon in both locations while Reports retains its document icon

### Requirement: Browser persists the last displayed discussion state
The browser SHALL store a bounded, versioned last-displayed baseline in localStorage, isolated by reader context, Host, Project and discussion. Later successful fetches SHALL compare against it before advancing it. First use SHALL initialize without marking every item changed. Failed fetches SHALL retain the baseline. Storage corruption or refusal SHALL fall back to memory without blocking the page.

#### Scenario: Page stays open while an agent updates content
- **WHEN** a later fetch returns a changed question or new reply
- **THEN** the browser compares it to the previously displayed baseline before saving the new displayed state

#### Scenario: Return after a reload
- **WHEN** a reader reopens the same discussion with a valid persisted baseline
- **THEN** the browser can distinguish content added or changed since its prior display

#### Scenario: Browser storage is unavailable
- **WHEN** localStorage throws or contains invalid state
- **THEN** discussion reading and responses continue using an in-memory comparison baseline

### Requirement: Fetched changes animate the affected content
New or changed fetched content SHALL receive a local update animation without resetting scroll, expanded cards or unsent form input. Identical fetches SHALL NOT replay animations. Reduced-motion users SHALL receive a static indicator. Animation SHALL remain independent of question revision/answer validity and discussion lifecycle.

#### Scenario: A new agent reply arrives
- **WHEN** a successful fetch adds one reply and leaves the other cards unchanged
- **THEN** the new reply is highlighted without flashing every card or clearing the reader's current answer

#### Scenario: Revalidation returns identical content
- **WHEN** the same semantic state is fetched again
- **THEN** no update animation repeats

### Requirement: Owner feedback and viewer reads have separate authority
Only the authenticated owner SHALL append responses to OPEN discussions. Whole-Project viewers SHALL read published OPEN/CLOSED discussions and assets without response controls. A changed question snapshot or no-longer-OPEN discussion SHALL reject an owner response with 409; invalid answers SHALL return 400. Responses SHALL NOT rewrite README or create journal receipts.

#### Scenario: Stale page
- **WHEN** the owner answers a question whose section changed since the page loaded
- **THEN** the API returns 409 and requests reloading the current question

#### Scenario: Discussion closed after page load
- **WHEN** an owner submits feedback after the discussion has been changed from OPEN to CLOSED
- **THEN** the API rejects the answer, preserves prior history and refreshes the displayed lifecycle rather than silently reopening the discussion

#### Scenario: Share viewer attempts a response
- **WHEN** a share viewer calls the response endpoint directly
- **THEN** the request is refused and the response log is unchanged

### Requirement: A discussion states its shared goal
Discussion frontmatter SHALL accept an optional nonempty one-line `goal` string. The discussion itself SHALL be the unit of shared goal; no separate goal entity, directory or identifier SHALL be introduced. Categories SHALL remain the grouping for sub-topics. The website SHALL show the goal under the discussion title, and its absence SHALL change nothing else.

#### Scenario: Discussion with a goal
- **WHEN** a discussion's frontmatter sets `goal: Replace the polling scheduler without downtime`
- **THEN** the discussion page shows that sentence under its title and the list row shows it as the row description

#### Scenario: Discussion without a goal
- **WHEN** a discussion omits `goal`
- **THEN** it renders, refreshes and accepts responses exactly as before

### Requirement: Questions track implementation separately from decision
Each question SHALL accept optional `work: TODO | DOING | DONE | SKIP`, independent of stored `status`. Absent `work` SHALL mean TODO. SKIP SHALL mean settled with nothing to implement. Only agents SHALL write `work`. DOING or DONE on a question that is not settled SHALL be reported as a diagnostic while the question still renders.

#### Scenario: Decided but not built
- **WHEN** a question is DECIDED and has no `work` field
- **THEN** it displays as settled and awaiting work, not as complete

#### Scenario: Work marked before a decision
- **WHEN** an OPEN choice question carries `work: DONE`
- **THEN** refresh and show report a diagnostic with its source line and the question does not count as complete

### Requirement: Settled questions record who decided them
A DECIDED question SHALL accept optional `decided_by: owner | agent`. Agent-decided questions SHALL count as settled immediately and SHALL be labelled as agent-decided. An owner response to an agent-decided question SHALL follow the existing pending-feedback flow so the owner can overturn the decision. An absent `decided_by` SHALL display no attribution.

#### Scenario: Agent settles a detail for the owner
- **WHEN** an agent resolves a question as DECIDED with `decided_by: agent` and no owner response
- **THEN** the card shows an agent-decided label, the progress counts it as settled, and the answer form remains available to the owner

#### Scenario: Owner overturns an agent decision
- **WHEN** the owner answers an agent-decided question differently
- **THEN** the question displays ANSWERED and appears in agent pending output until the agent processes it

### Requirement: Subgoals are comment-only work units
In addition to choice, multi, confirm and text, a question SHALL accept `type: subgoal`. A subgoal SHALL have no options, preference or decision. Its stored status SHALL be OPEN, DEFERRED or DROPPED, and it SHALL count as settled from creation. Owners SHALL be able to comment on a subgoal. Typed answers to a subgoal SHALL be rejected with 400. Agents SHALL acknowledge and reply to subgoals exactly as they do for other questions.

#### Scenario: Owner annotates a subgoal
- **WHEN** the owner submits a comment on an OPEN subgoal in an OPEN discussion
- **THEN** the comment is appended, the subgoal displays ANSWERED until acknowledged, and its `work` state is unchanged

#### Scenario: Subgoal completion advances progress
- **WHEN** an agent sets a subgoal's `work` to DONE
- **THEN** the discussion's completed count increases by one without any owner answer

#### Scenario: Invalid subgoal metadata
- **WHEN** a subgoal declares options, a preference, a decision or status DECIDED
- **THEN** refresh and show report a diagnostic with its source line and the website renders an error card

### Requirement: Questions cite Reports
A question SHALL accept optional `refs`: a list of Report IDs (`R<NNNN>`), each optionally followed by `#<heading-anchor>`. A card SHALL show one badge per cited Report and anchor. Relative Markdown links that resolve to a registered Report bundle SHALL also count as references when they appear in question descriptions or agent replies. The same Report MAY be cited any number of times. A ref to an unregistered Report SHALL be reported as a diagnostic.

#### Scenario: Structured references render as badges
- **WHEN** a question lists `refs: [R0012, R0014#benchmarks]` and both Reports are registered
- **THEN** its card shows two badges with the Report titles, each linking to the Report, the second linking to the `benchmarks` heading

#### Scenario: Reference to a missing Report
- **WHEN** a question lists `refs: [R0099]` and no such Report is registered
- **THEN** refresh reports a diagnostic and the card shows a warning badge rather than a broken link

#### Scenario: Agent reply cites a Report
- **WHEN** an agent reply's text contains a relative Markdown link to a registered Report bundle
- **THEN** the link renders normally and the Report lists that question among its references

### Requirement: Reports list the discussions that cite them
Refresh SHALL publish each question's resolved Report references in `discussions.json`. A Report page SHALL list the OPEN and CLOSED discussions and the question titles that reference it, linking to each question's anchor. DRAFT discussions SHALL NOT appear. The list SHALL be shown only to the owner and to whole-Project viewers.

#### Scenario: Report cited from two discussions
- **WHEN** questions in D0002 and D0005 both reference R0012
- **THEN** the R0012 page lists both questions under their discussions with links to `/d/<n>#<ID>`

#### Scenario: Citation from a draft
- **WHEN** only a DRAFT discussion references a Report
- **THEN** the Report page shows no discussion references

#### Scenario: Document-scoped viewer
- **WHEN** a viewer whose grant covers only that Report opens it
- **THEN** no discussion references are shown

### Requirement: Discussions show two-axis progress
A discussion SHALL derive progress over its countable units: every question except DROPPED and DEFERRED. The progress SHALL partition those units into completed (`work` DONE or SKIP), settled awaiting work, waiting for the owner, awaiting an agent response, and other unsettled. A unit SHALL be settled when it is DECIDED or a subgoal. DEFERRED units SHALL be shown beside the progress, not counted.

#### Scenario: Mixed discussion
- **WHEN** a discussion has 2 DONE questions, 1 DECIDED question with TODO work, 1 subgoal with DOING work, 1 OPEN question with no response, 1 ANSWERED question and 1 DROPPED question
- **THEN** progress reads 6 counted units: 2 completed, 2 settled awaiting work, 1 waiting for the owner and 1 awaiting the agent, with settled 4/6 and completed 2/6

#### Scenario: Owner response arrives
- **WHEN** the owner answers the only question waiting for them
- **THEN** after the response is accepted, that unit moves from waiting for the owner to awaiting the agent without an agent refresh

### Requirement: Browser renders progress compactly
The discussion header SHALL show two progress bars, settled and completed, each with its count, plus a text summary of the remaining buckets. Each list row SHALL show the same counts compactly, and the waiting-for-owner count SHALL be the most prominent. The question overview SHALL let readers filter by work state. Cards SHALL show work, decider and reference badges. Owners SHALL NOT edit `work` from the browser.

#### Scenario: Read progress at a glance
- **WHEN** the owner opens a discussion page on desktop or a 390px viewport
- **THEN** the header shows the settled and completed bars with their counts and the remaining-bucket summary without overflow, built from existing shadcn primitives

#### Scenario: Filter to unfinished work
- **WHEN** a reader selects the "awaiting work" filter in the overview
- **THEN** only settled units whose work is TODO or DOING are highlighted and linked

### Requirement: Agents update work and review outstanding work through the CLI
The CLI SHALL provide `discussion work <D>/<ID> <TODO|DOING|DONE|SKIP>`, which rewrites only that question's `work` field under mtime-and-hash locking and refuses invalid states. `discussion todo` SHALL list settled, incomplete units in OPEN discussions. `discussion resolve` SHALL accept `--work` and `--by`; without `--by` it SHALL record `owner` when it acknowledges owner responses and `agent` otherwise. `discussion show` SHALL include progress counts.

#### Scenario: Mark work done
- **WHEN** an agent runs `memon discussion work D0003/CACHE-LAYER DONE` on a DECIDED question
- **THEN** only the `work` value in that fence changes, all other bytes remain identical, and the next show reports the unit as completed

#### Scenario: Conflicting edit
- **WHEN** the README changes after the agent reads it for a work update
- **THEN** the command exits 9 and does not overwrite the concurrent edit

#### Scenario: Resolve without owner input
- **WHEN** an agent resolves a question with no pending owner response and does not pass `--by`
- **THEN** the question is written with `decided_by: agent`

### Requirement: Goal-progress fields stay within FS convention 12
The goal, work, decider and reference fields SHALL be optional, and existing discussions SHALL remain valid without them. The response event log format SHALL NOT change. Introducing these fields SHALL NOT change the FS convention marker or migrate project data.

#### Scenario: Existing discussion after upgrade
- **WHEN** a discussion written before this change is refreshed by the new CLI
- **THEN** it produces no new diagnostics, and its DECIDED questions count as settled awaiting work
