# Steward response · Recall ReleaseGate Milestone V1

New since the accepted registry, I added a separate ReleaseGate consumer contract and a live-read Release Desk. Each synthetic tranche is bound to its owner, recipient, decision version, and unique grant/tranche pair. Claim rechecks Recall; direct tests cover wrong signers, duplicate tranches, blocked/stale decisions, registry failure, and cancel/replace.

Finalized StudioNet proofs include authentic correction and retraction, a preserved pre-notice claim, and preflighted host/caller rejections. Both live owner reviews returned UNCERTAIN, so the real grant remains blocked. SUPPORTED recovery is fixture-only. ReleaseGate stores instructions; it does not transfer funds. Records are synthetic; StudioNet is a simulator.
