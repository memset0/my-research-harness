## MODIFIED Requirements

### Requirement: Capabilities derive from the level
The levels SHALL grant these capabilities, and route handlers and navigation SHALL check capabilities rather than raw levels:

| capability | super_admin | admin | user | guest |
|---|---|---|---|---|
| `manage_accounts` (accounts) | yes | no | no | no |
| `configure_instance` (file access and other instance settings) | yes | no | no | no |
| `access_clusters` (cluster monitoring, GPU pool, reading cluster announcements) | yes | yes | no | no |
| `post_announcements` (posting, editing and deleting cluster announcements) | yes | no | no | no |
| `manage_project_grants` (user read grants) | all Projects | all Projects | no | no |
| Project reach | full owner reach, all Projects | full owner reach (reads and writes), all Projects | read-only, granted Projects/documents | share links and public pages only |

#### Scenario: Admin lacks instance configuration
- **GIVEN** an `admin` session
- **WHEN** it requests the Users card's API or the file-access settings API
- **THEN** the response is `403` and no configuration is read or written

#### Scenario: Only the super admin posts announcements
- **WHEN** an `admin` session or token requests `POST /api/announcements`
- **THEN** the response is `403` and nothing is stored
