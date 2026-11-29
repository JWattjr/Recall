import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const proof = JSON.parse(await fs.readFile(path.join(root, "deployments", "release-gate-v1-proof.json"), "utf8"));
const txRows = proof.transactions.map((tx) => {
  const fixture = tx.operation.startsWith("fixture-");
  const outcome = tx.expected_rejection ? "Rejected · FINALIZED / ERROR" : "Executed · FINALIZED / SUCCESS";
  const semantic = tx.semantic_outcome?.validity
    ? `; semantic result ${tx.semantic_outcome.validity}`
    : "";
  return `| ${fixture ? "Fixture only · " : ""}${tx.operation} | [${tx.hash}](${tx.explorer}) | ${outcome}${semantic} |`;
}).join("\n");
const evidenceRows = Object.entries(proof.evidence_preflight).flatMap(([kind, docs]) => docs.map((doc) =>
  `| ${kind} | [Europe PMC / source URL](${doc.url}) | ${doc.identifier} · HTTP 200 × ${doc.samples} · ${doc.canonical_digest} · identifier match: ${doc.all_identifier_matches} |`
)).join("\n");

const markdown = `# Recall ReleaseGate Milestone V1 proof

Generated ${proof.generated_at}. Network: ${proof.network.name}, chain ${proof.network.chain_id} (hosted simulator).

## Contracts

- Accepted Recall registry: [${proof.accepted_registry.address}](${proof.accepted_registry.explorer}) · normalized source SHA-256 \`${proof.accepted_registry.source_sha256}\`.
- ReleaseGate: [${proof.release_gate.address}](${proof.release_gate.explorer}) · pinned registry ${proof.release_gate.registry_address}.
- Fixture-only registry: [${proof.fixture_fallback.registry_address}](${proof.fixture_fallback.registry_explorer}).
- Fixture-only ReleaseGate: [${proof.fixture_fallback.release_gate_address}](${proof.fixture_fallback.release_gate_explorer}).
- [Sanitized proof snapshot](../deployments/release-gate-v1-proof.json) lists every persisted hash and expected final status without private keys or raw receipts. [Network verification](../deployments/release-gate-v1-network-verification.json) records fresh SDK receipt and finalized-state readbacks.

The accepted registry deployment and archived cases were left in place. ReleaseGate is a separate consumer contract. It stores non-monetary instructions only and never holds or transfers funds.

## Authentic correction

Europe PMC records [original PMID 28664264](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:28664264%20AND%20SRC:MED&resultType=core&format=json) and [correction PMID 29294252](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29294252%20AND%20SRC:MED&resultType=core&format=json) were registered under DOI \`10.1007/s12687-017-0310-z\`. The material-correction transaction finalized and advanced the source to CORRECTED v2. Parent and child were blocked; the parent was subsequently reassessed twice and remains blocked because both live outcomes were UNCERTAIN. No live dependent release was restored. The independent branch stayed available. The completed claim and unrelated claim remain recorded.

## Authentic retraction

Europe PMC indexed original [PMID 29641633](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29641633%20AND%20SRC:MED&resultType=core&format=json) and authentic retraction [PMID 29940049](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29940049%20AND%20SRC:MED&resultType=core&format=json) identify DOI \`${proof.authentic_retraction.doi}\`. The notice finalized as RETRACTION, advancing the source to RETRACTED v2 and blocking the dependent parent and child. The dependent claim after the notice was rejected; the claim finalized before the notice remains in history. The run records the notice at [Explorer](${`https://explorer-studio.genlayer.com/tx/${proof.authentic_retraction.notice_transaction}`}), the preserved claim at [Explorer](${`https://explorer-studio.genlayer.com/tx/${proof.authentic_retraction.completed_claim}`}), and rejected held claim at [Explorer](${`https://explorer-studio.genlayer.com/tx/${proof.authentic_retraction.held_claim_rejection}`}).

## Evidence checks

Immediately before each authentic notice write, the exact registered source and notice URLs were fetched three times off-chain. The canonical Europe PMC record (PMID, DOI, title, publication types, abstract and correction entries) had the same digest on all samples and passed identifier matching. Host and caller negative cases were also preflighted against exact URLs before the compliant rejection writes.

| Evidence | URL | Result |
| --- | --- | --- |
${evidenceRows}

## Fixture-only recovery

${proof.fixture_fallback.label}. Reason: ${proof.fixture_fallback.reason}

On the separately deployed deterministic fixture, an explicit supported parent reassessment moved the parent to ACTIVE v2. The child remained BLOCKED_REASSESSMENT v1. The old held instruction became SUPERSEDED; a replacement tied to v2 was claimed and its entitlement was consumed once. This does not claim an authentic notice or a successful live LLM reassessment.

## Direct and frontend checks

- ReleaseGate and fixture registry: GenVM lint and SDK validation pass.
- Direct tests: ReleaseGate signer, duplicate tranche across fresh IDs, unchanged-version block, stale version, registry failure, cancel and replace; evidence canonicalization/retry tests also pass.
- Frontend: TypeScript check and unit tests pass. The live runner invokes the app’s shared write function with a scripted EIP-1193 provider backed by faucet-funded test keys. It exercises GenLayer fee estimation and applies the x10 multiplier. The desktop production check separately verified the live reads. Interactive wallet signing in the desktop browser was not part of that check.
- \`npm run verify:network\` passed all 28 accepted-registry checks and 65 ReleaseGate checks, including finalized status and contract destination for all ${proof.transactions.length} recorded transactions. Run it from \`frontend\` after \`npm ci\` in a public clone. It reads the published snapshots and saves its reports under ignored \`.data/\`.

## Transaction record

“Executed” means finalized execution succeeded. “Rejected” means a finalized ERROR/rollback was expected and left state unchanged. The two live correction owner-reassessment transactions executed, but their semantic result was UNCERTAIN, which left the authorization blocked. Fixture transactions are called out separately.

| Stage | Transaction | Result |
| --- | --- | --- |
${txRows}

## Limits and unproven claims

StudioNet is a hosted simulator, not a production chain. Grant instructions, owners and recipients are synthetic. The authentic clinical publications/retraction/correction are real public records, but the simulated grant purpose and entitlement are not real. Live owner reassessment did not reach SUPPORTED; successful recovery is fixture-only. Contest/overturn, publisher reversal, destination identity and cryptographic publisher signatures are not proven by this milestone. ReleaseGate does not release money.
`;

await fs.writeFile(path.join(root, "docs", "RELEASE_GATE_V1_PROOF.md"), markdown);
console.log(`Rendered docs/RELEASE_GATE_V1_PROOF.md (${proof.transactions.length} transactions).`);
