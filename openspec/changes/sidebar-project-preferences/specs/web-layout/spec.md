# Spec Delta

## ADDED Requirements

### Requirement: Each account arranges its sidebar Projects in settings
The Settings area SHALL offer a Preferences page to every signed-in account. The page SHALL list every Project the account can see, in the account's sidebar order. Each row SHALL be draggable to a new position and SHALL also offer move up and move down buttons. Each row SHALL have a switch that controls whether the Project shows in the sidebar. Order changes SHALL save to `memon:sidebar:project-order` and visibility changes to `memon:sidebar:hidden-projects` (Host-qualified Project identities). Both SHALL use the dashboard's browser-first preference behavior, and the sidebar SHALL reflect a change without a reload.

#### Scenario: Reorder from settings
- **WHEN** an account drags Project B above Project A on the Preferences page
- **THEN** the page and the sidebar list B before A, and the order is saved for that account

#### Scenario: Reorder without a pointer
- **WHEN** an account presses the move-up button on the second row
- **THEN** that Project becomes first and the order is saved

#### Scenario: Hide a Project
- **WHEN** an account switches off a Project on the Preferences page
- **THEN** the sidebar no longer lists that Project, and the Preferences page still lists it with the switch off

### Requirement: Sidebar omits hidden Projects
The sidebar SHALL leave out every Project listed in the account's hidden-Projects preference, except the Project that contains the current page. Projects not named in either preference SHALL be shown, after the ordered ones in API order. Hiding SHALL change only navigation: the Project stays reachable by URL and in Project lists elsewhere.

#### Scenario: Current page in a hidden Project
- **WHEN** an account opens a page of a Project it has hidden
- **THEN** the sidebar shows that Project while the page is open

#### Scenario: Newly granted Project
- **WHEN** an account gains access to a Project absent from its saved preferences
- **THEN** the sidebar shows the Project after the ordered Projects

### Requirement: Cached preferences render before the server responds
On every page load, a preference SHALL render first from the browser cache of the current account, then reconcile with that account's server preference when the request returns. A server value newer than the cached one SHALL replace it. An unsaved local change SHALL be retried and win. Browser caches of different accounts SHALL be stored under separate keys.

#### Scenario: Sidebar from cache
- **WHEN** an account with a cached sidebar order reloads a page
- **THEN** the sidebar uses the cached order before the preference request returns

#### Scenario: Two accounts in one browser
- **WHEN** account A hides a Project and account B then signs in to the same browser
- **THEN** B's sidebar does not use A's cached preferences
