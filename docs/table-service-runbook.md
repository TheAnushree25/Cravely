# Table service runbook

## Switches
Enable in this order: branch assignment, local print and confirm, scoped checkout and collection, staff board, tracking snapshots, then SSE.

## Incident
If access or payment integrity fails, stop new binding and placement. Keep verified payment callbacks, existing tickets, snapshots and receipts available. Fall back from SSE to snapshot polling, then staffed manual updates.

## Rollback
Restore the previous compatible release only after checking schema compatibility. Do not drop additive columns or restore a stale database over new sales. Replay outbox from durable state and reconcile provider IDs.

## Pending real-world checks
Physical QR scans, live Razorpay charges, customer messages and production sign-off stay pending until performed on staging or a staffed branch.
