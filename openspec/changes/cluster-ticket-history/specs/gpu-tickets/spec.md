## ADDED Requirements

### Requirement: Ended ticket history on the cluster dashboard
The cluster dashboard SHALL let a viewer with `access_clusters` browse every ended ticket it may see in full, regardless of when it ended, newest first. The history SHALL be loaded only when the viewer opens the ended section, SHALL be filterable by Project and node, and SHALL show at most 50 rows until the viewer asks for more. Tickets the viewer may not see in full SHALL NOT appear in the history. The overview response SHALL keep listing only tickets that ended within the last 24 hours.

#### Scenario: Ticket ended days ago
- **GIVEN** ticket `T0003` for `project-a` on `node-01` was released three days ago
- **WHEN** the super admin opens the Tasks tab and expands the ended section
- **THEN** `T0003` is listed with status `RELEASED`, and filtering by Project `project-b` hides it

#### Scenario: Admin history excludes other Projects
- **GIVEN** an admin granted only `project-a`, and an ended ticket for `project-b`
- **WHEN** the admin requests `GET /api/clusters/ticket-history`
- **THEN** the response contains no `project-b` ticket
