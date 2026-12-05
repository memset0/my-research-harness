## Context

A ticket stays `GRANTED` until release or expiry reclaims it: both cancel the ticket's Slurm steps, kill its herdr terminals, take a GPU snapshot and push its Run directories, all on the node through memon's herdr machine. When the node disappears (its hold job is cancelled by the cluster), every one of those steps fails, so the ticket never ends.

## Goals / Non-Goals

**Goals:** end such tickets automatically with their own status; keep the decision deterministic and based on what memon already knows.

**Non-Goals:** detecting a cancelled hold by itself (memon does not query Slurm); pushing a lost ticket's Runs from another node; treating a temporarily unreachable node as lost.

## Decisions

- **The registry decides.** A node counts as lost when it is no longer registered or its `available_until` has passed. Unreachability alone is not enough: herdr lines drop for minutes during NFS stalls and network outages while the tasks keep running, and ending tickets then would lose work. An operator, or the operator's own automation that watches the hold job, records a cancelled hold by updating the registry.
- **A new status, not a reason on `EXPIRED`/`RELEASED`.** Callers and the dashboard can tell a lost node from a normal end without parsing reasons; `LOST` renders as a failure.
- **No node contact.** Lost tickets skip reclaim, the GPU snapshot and the push. The push state becomes `PUSH_FAILED` with an explanation when the ticket had a checkout, so the holder knows to push Run directories by hand from the shared checkout.
- **Order in the tick.** Lost tickets are ended before the expiry pass, so an expired ticket on a lost node also ends as `LOST` instead of retrying its reclaim forever.

## Risks / Trade-offs

- A node removed from the registry by mistake ends its tickets as `LOST`, although their tasks may still run there. Mitigation: removing a node is a deliberate operator edit; the reason names the node.
- Dirty-GPU records of a lost node stay until the node returns and a snapshot shows the GPUs idle; they do not affect other nodes.
