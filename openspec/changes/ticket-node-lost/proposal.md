## Why

When a cluster takes back a compute node (for example, its Slurm hold job is cancelled), every ticket granted on it stays `GRANTED` forever. Release and expiry both need to reach the node to reclaim it, so they keep failing with "release pending" or "expiry reclaim pending", and the ticket keeps its GPUs in the pool's books. The owner wants such tickets ended automatically, with a status of their own, so that they are not confused with a normal release or expiry.

## What Changes

- New terminal ticket status `LOST`: a granted ticket whose node has left the registry, or whose node's `available_until` has passed, ends as `LOST` on the next broker tick, with `ended_at` and a reason naming the node.
- Releasing such a ticket ends it as `LOST` immediately instead of failing with "release pending".
- Nothing is reclaimed or pushed on a lost node; a ticket that had a checkout records `PUSH_FAILED` with an explanation that its Run directories were not pushed.
- A lost ticket no longer holds GPUs, so a node that returns under the same name can be granted again.
- The cluster dashboard shows `LOST` as a failure, and the GPU-ticket skill explains it.

## Capabilities

### New Capabilities

### Modified Capabilities
- `gpu-tickets`: tickets on a node that is no longer available end as `LOST`.

## Impact

- Central: the ticket broker, the ticket store and the ticket status type, and the cluster dashboard badge.
- Bundled skill `memon-research/gpu-tickets.md` (documentation only); the CLI needs no change because `memon ticket wait` already treats any status other than `QUEUED`/`GRANTED` as ended.
- Operators who end a node's hold should remove the node from the registry or set its `available_until` to the end time; the tickets on it then end as `LOST`.
