## ADDED Requirements

### Requirement: Tickets on a lost node end as LOST
A `GRANTED` ticket whose node is no longer registered, or whose node's `available_until` has passed, SHALL end with the status `LOST`, an offset-qualified `ended_at` and a reason that names the node. The broker SHALL do this on its next tick, before it reclaims expired tickets, and a release of such a ticket SHALL end it as `LOST` at once. Ending a ticket as `LOST` SHALL NOT contact the node. A lost ticket that had a checkout SHALL record the push as `PUSH_FAILED`, with output saying that its Run directories were not pushed. A lost ticket SHALL NOT hold GPUs, so a node registered again under the same name can be granted to queued tickets. `LOST` is distinct from `RELEASED`, `EXPIRED` and `FAILED`.

#### Scenario: Node removed from the registry
- **GIVEN** ticket `tk_7h3q9m2xw4ra` is `GRANTED` on node `node-01`
- **WHEN** the operator removes `node-01` from the registry
- **THEN** on the next tick the ticket is `LOST` with reason `node node-01 is no longer registered`, its push is `PUSH_FAILED`, and nothing is run on the node

#### Scenario: Hold ended early
- **GIVEN** ticket `tk_7h3q9m2xw4ra` is `GRANTED` on node `node-01`
- **WHEN** the operator sets `node-01`'s `available_until` to a past time because its hold was cancelled
- **THEN** on the next tick the ticket is `LOST`, and once `node-01` is registered again with a future `available_until`, a queued whole-node ticket is granted on it

#### Scenario: Release of a lost ticket
- **GIVEN** ticket `tk_7h3q9m2xw4ra` is `GRANTED` on a node that is no longer registered
- **WHEN** its owner runs `memon ticket release tk_7h3q9m2xw4ra`
- **THEN** the ticket ends as `LOST` instead of staying `GRANTED` with "release pending"
