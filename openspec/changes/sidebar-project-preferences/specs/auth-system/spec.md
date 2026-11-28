# Spec Delta

## ADDED Requirements

### Requirement: UI preferences belong to the signed-in account
`GET` and `PUT /api/ui-preferences` SHALL serve every signed-in account of any level. Each account SHALL read and write only its own rows. The super admin SHALL keep the rows keyed by the configured owner username. Other accounts SHALL be keyed by account id, so that renaming does not orphan their rows. Requests without an account, such as anonymous or share-link sessions, SHALL be refused, and their preferences SHALL stay in the browser.

#### Scenario: User account saves a preference
- **WHEN** a `user`-level account PUTs a preference and then GETs it
- **THEN** it reads back its own value

#### Scenario: Accounts are isolated
- **WHEN** account A has saved a preference and account B GETs the same key
- **THEN** B receives `found: false`

#### Scenario: Share viewer
- **WHEN** a share-link session without an account requests `/api/ui-preferences`
- **THEN** the request is refused with 401 or 403 and no row is read or written

### Requirement: Every signed-in account opens Settings
The account menu SHALL offer Settings to every signed-in account. The `/manage` area SHALL show its Preferences section to every account. The other sections SHALL keep their capability gates on both navigation and routes.

#### Scenario: User-level account
- **WHEN** a `user`-level account opens `/manage`
- **THEN** it lands on Preferences, and requests to the cluster, access-control and traffic sections are still refused
