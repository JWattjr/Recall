# Recall ReleaseGate Milestone V1 submission

In the Portal, open **Builder → Milestones → Recall → next milestone v1**. Use the title, description, reviewer steps, expected outcome, and evidence rows in [Portal fields](submission/portal-fields.json). Select **Governance** if offered. The Release Desk is the demo URL.

The milestone adds a separate consumer that checks Recall again when a recipient claims a synthetic grant tranche. A blocked decision can invalidate a queued instruction at the same version. Each grant and tranche pair can be claimed at most once across all instruction IDs.

Start with the [Release Desk](https://recall-genlayer.vercel.app/release-desk) and the [proof manifest](PROOF_MANIFEST.md). The [ReleaseGate address](https://explorer-studio.genlayer.com/address/0xe44F910eB995AF73A8CB01B21687bcCeE531c0F5), [accepted baseline registry](https://explorer-studio.genlayer.com/address/0x790b3faD72076e1A5A3eA3C1FE84FfA09435aB05), [fixture ReleaseGate](https://explorer-studio.genlayer.com/address/0x45A9E0b3e22dc496804D16B9245b033427B222f9), and [fixture registry](https://explorer-studio.genlayer.com/address/0xd766EBd2E18DACc582CfE28b39e448dC6A85624B) each get a separate **GenLayer Explorer Contract** evidence row. All four contracts are on StudioNet 61999.

Both authentic notices finalized. The two live correction reassessments returned `UNCERTAIN` and the synthetic grant remains blocked. The separate deterministic fixture demonstrates `SUPPORTED` recovery, a successful replacement claim, and a child that stays blocked.

The earlier [project submission handoff](OWNER_SUBMISSION.md) covers the accepted registry release. Use the milestone fields for this submission.
