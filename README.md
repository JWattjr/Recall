# Recall

**Evidence changes. Decisions follow.** Recall asks: “This evidence was corrected or withdrawn. Which decisions now need reviewing?”

[Open Recall](https://recall-genlayer.vercel.app) · [Proof](docs/PROOF_MANIFEST.md) · [Demo](docs/DEMO.md) · [Tutorial](docs/TUTORIAL.md) · [Submission handoff](docs/OWNER_SUBMISSION.md)

Application repository: [JWattjr/Recall](https://github.com/JWattjr/Recall). Recall builds on the [Evidence Retraction Registry contract accepted September 28, 2026](https://portal.genlayer.foundation/contribution/212407). This repository preserves that history and adds the complete application: recorded cases, live finalized reads, wallet workflows, proof inspection, owner recovery, verified correction and retraction cases, and the ReleaseGate consumer with its Release Desk. The earlier accepted contract is disclosed, not claimed as new work.

GenLayer independently reads a registered publication and a notice. A material correction or retraction versions changed evidence and atomically disables every reachable future authorization in a bounded dependency graph. Unrelated branches remain active. Owners explicitly reassess blocked decisions against current evidence; recovering a parent never recovers its children.

The grants and authorizations are synthetic fixtures; Europe PMC publications are authentic public records. Active describes registry state, not scientific truth or publisher certification. Recall cannot reverse completed payments or establish institutional authority.

## Try the workspace

No wallet is needed to explore either recorded retraction or material correction, inspect citations and digests, or trace direct/transitive dependents. Mobile uses an accessible list. **Live network** reads timestamped finalized state for the explicit case manifest, for both cases: `decision-a` recovered to ACTIVE v2 while `decision-b`, `correction-parent-doi` and `correction-child-doi` remain blocked. Failed live reads retain an explicitly labeled snapshot. There is no global source/decision listing view; add known IDs to this browser's bounded manifest.

[Release Desk](https://recall-genlayer.vercel.app/release-desk) reads ReleaseGate and the accepted Recall registry live through the GenLayer SDK. It queues synthetic, non-monetary tranche instructions bound to the exact owner, recipient, decision version and unique grant/tranche key; recipients can claim only while the current Recall view remains eligible. The contract never holds or transfers funds. The authentic correction and retraction proofs block dependent instructions. Both live owner reassessments on the correction case returned UNCERTAIN and left the real grant blocked; the separately labeled deterministic fixture is the only successful replacement/recovery demonstration.

**Local rehearsal** is scripted and generates no hashes or consensus. **Proof & history** separates historical receipts, dated owner-recovery proof, live state and off-chain availability checks.

To write, connect an EIP-1193 wallet on StudioNet 61999. Register a publication source and decisions with a frozen purpose and valid dependencies. The registering wallet becomes decision owner; only that wallet can reassess. The preflighted notice example pairs DOI `10.11607/prd.476` with its published retraction. Register a new copy of that study before submitting: historical sources are already withdrawn. No public server signing endpoint exists.

## Verified deployment

| Item | Value |
|---|---|
| Network | GenLayer StudioNet, chain 61999; hosted development simulator |
| RPC | `https://studio.genlayer.com/api` |
| Contract | `0x790b3faD72076e1A5A3eA3C1FE84FfA09435aB05` |
| ReleaseGate | [StudioNet Explorer](https://explorer-studio.genlayer.com/address/0xe44F910eB995AF73A8CB01B21687bcCeE531c0F5) · `0xe44F910eB995AF73A8CB01B21687bcCeE531c0F5` |
| Contract source | [Source](contracts/evidence_retraction_registry.py), matched by SHA-256 |
| Runner | `py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6` |
| Source SHA-256, normalized LF / trimmed end | `fd2d74310d6b59fe58b0a05c8139b143c54436e7dbe98772636855d38590676c` |

On 9 October 2026 the protected instance finalized 12 successful writes, including deployment, plus two deliberate host/caller rollback transactions. Prior consensus-rejected PMID and retrieval attempts remain archived separately. A real retraction and an explicit percentage correction each produced source v2 and blocked direct/transitive dependents while preserving an independent branch. Owner reassessment restored decision-a to ACTIVE v2 / SUPPORTED; decision-b stayed blocked. Every transition matched finalized state reads. See [proof manifest](docs/PROOF_MANIFEST.md) and [verification](docs/RELEASE_VERIFICATION.md).

### ReleaseGate Milestone V1 · 29 November 2026

ReleaseGate is a new consumer contract deployed separately from the accepted registry. Its claim path reads the pinned Recall decision synchronously and rejects stale, blocked, replaced, duplicate, wrong-owner or wrong-recipient instructions. Seven direct tests cover signer checks, cross-ID tranche duplication, unchanged-version blocking, stale versions, registry failure, and cancel/replace. The Release Desk at `/release-desk` displays current finalized state and eligibility from the GenLayer SDK.

The fresh StudioNet proof finalized an authentic material correction and an authentic retraction. The correction case advanced its source to CORRECTED v2; the later owner reviews returned UNCERTAIN and the parent/child remain blocked. The retraction case advanced its source to RETRACTED v2, blocked parent and child, rejected a post-notice claim, and preserved an earlier completed claim. Preflight recorded stable canonical JSON digests and identifier matches over three fetches per evidence URL. Preflighted host and caller attacks were rejected. The complete supported parent recovery and replacement claim are shown only on separate fixture contracts, explicitly labeled as fixture-only.

See the [ReleaseGate proof report](docs/RELEASE_GATE_V1_PROOF.md), the sanitized [proof snapshot](deployments/release-gate-v1-proof.json), and the [network verification snapshot](deployments/release-gate-v1-network-verification.json). The fixture contracts are [ReleaseGate](https://explorer-studio.genlayer.com/address/0x45A9E0b3e22dc496804D16B9245b033427B222f9) and [fixture registry](https://explorer-studio.genlayer.com/address/0xd766EBd2E18DACc582CfE28b39e448dC6A85624B); neither represents an authentic live assessment.

## Reproduce

Frontend needs Node.js 20.9+ (release used 24.12.0):

```powershell
cd frontend
npm ci
npm run dev
# http://localhost:3000
npm run typecheck
npm test
npm run build
npm start
```

Read-only exploration needs no environment variables. Next.js 16.3.8, React 19.2.4, genlayer-js 2.0.0 and viem 2.57.2 are pinned. Fonts are self hosted. Vercel deploys `frontend`; configure that root in your own Git integration or run `vercel --prod` there. Forks should create their own project.

Contract setup from this repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\genvm-lint.exe check contracts/evidence_retraction_registry.py --json
.\.venv\Scripts\genvm-lint.exe schema contracts/evidence_retraction_registry.py --output contracts/abi.json
.\.venv\Scripts\genvm-lint.exe check contracts/release_gate.py --json
.\.venv\Scripts\genvm-lint.exe check contracts/release_gate_fixture_registry.py --json
```

The shipping run used the existing parent-directory environment; exact commands and results are in [release verification](docs/RELEASE_VERIFICATION.md) and the [ReleaseGate proof report](docs/RELEASE_GATE_V1_PROOF.md). Direct tests mock web/model I/O. `npm run verify:network` performs SDK-only reads of the accepted v3 and ReleaseGate deployments. Its legacy full receipt audit and all scripted test keys stay under the gitignored `.data/` directory; the tracked ReleaseGate verification snapshot contains only safe checks and final readbacks. The live ReleaseGate proof runner funds generated test keys with the StudioNet faucet and saves each transaction hash before polling so a run can resume without resubmitting.

## Mechanism

```mermaid
flowchart LR
  UI[Evidence workspace] -->|fixed views| RPC[StudioNet RPC]
  UI --> Wallet[EIP-1193 owner wallet]
  Wallet -->|signed writes| Registry[Versioned registry]
  Registry --> Validators[Independent fetch and judgment]
  Validators --> Publications[Europe PMC / authorized publishers]
  Validators -->|validated schema and citations| Registry
  Registry --> Walk[Atomic bounded graph traversal]
  Walk --> Block[Disable reachable authorizations]
  Registry --> Recovery[Owner reassessment]
  Recovery --> Version[New parent version; children still blocked]
```

Bounds: 12 sources and 24 decisions per registrant; global safety ceilings 256 sources and 512 decisions; 16 stored notices per source lifetime, two UNCERTAIN results per source version, eight reporters, four source and four decision parents, eight decision versions, 40 source history entries, three notice references and 20,000-byte strict UTF-8 bodies. No global notice quota is consumed by uncertainty. Edges refer to earlier active decisions. Read [architecture](docs/ARCHITECTURE.md), [security](docs/SECURITY_NOTES.md), and [tests](docs/TEST_MATRIX.md).

Publisher identity, signatures, resolved DNS destinations, redirects, freshness and institutional authority are not authenticated. Off-chain preflight does not prove validator availability. Explorer routing is unverified, so IDs are copyable. Production-chain operation is untested. V2 proofs/documents remain under deployments/v2 and docs/archive-v2. The abandoned preliminary protected attempt is archived under deployments/v3-preliminary. V1 proofs remain under `deployments/v1/`; v1 submission documents remain under `docs/archive-v1/`, alongside `docs/HISTORICAL_*`.

Recall differs from Bullseye and charter work-acceptance apps through persistent evidence dependencies, transitive invalidation and explicit recovery. No ecosystem-wide originality or Portal award claim is made. The owner must review current authenticated Portal task rules and submit manually.

## Steward-requested protections

Only each source registrant or its explicitly authorized reporters may submit notices. Quotas, version, reporter, lifetime/uncertainty and exact host checks execute before any web/model work. Registration requires a DOI or PMID and a frozen 1–3-host allowlist; empty hosts select NCBI/Crossref/Europe PMC. Both leader and every validator enforce identifier presence in cited fetched notice text. NCBI `PMID: <digits>` label spacing is normalized; DOI matching is case-insensitive and boundary-checked.

Applied correction/retraction blocks immediately and opens a 72-hour registrant-only, one-time contest. An overturn preserves all history, creates a new source version and removes only its own blockers. Other notices, later owner review and changed/inactive upstream decision versions prevent automatic restoration. After the window, a retracted source accepts only a matching publisher reversal. Ordinary owner recovery still never restores children. Contest/reversal is direct-test-only: no publisher reversal was fabricated or exercised live. Host/identifier checks are not cryptographic publisher signatures; registrants may choose untrustworthy hosts. See SECURITY_NOTES.md.

The existing Portal submission bd6c877a… receives these changes and the short [steward response](docs/submission/STEWARD_RESPONSE.md). The owner reviews updated fields and resubmits; no replacement contribution is created.
