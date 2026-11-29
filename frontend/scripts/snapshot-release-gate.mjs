import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const input = path.join(root, ".data", "release-gate-v1", "manifest.json");
const output = path.join(root, "deployments", "release-gate-v1-proof.json");
const manifest = JSON.parse(await fs.readFile(input, "utf8"));
assert.equal(manifest.network?.chain_id, 61999, "Proof must target StudioNet");
assert.equal(manifest.baseline_registry?.verified, true, "Accepted registry source must be verified");
assert.equal(manifest.fallback_fixture?.completed, true, "Required fixture fallback must be complete");
assert.ok(manifest.operations?.length >= 35, "Expected the full ReleaseGate transition proof");
for (const operation of manifest.operations) {
  assert.equal(operation.status, "FINALIZED", `${operation.operation} must be finalized`);
  assert.ok(operation.hash?.startsWith("0x"), `${operation.operation} must have a persisted transaction hash`);
}

const registryState = manifest.final_state.registry;
const releaseGateState = manifest.final_state.release_gate;
const fixture = manifest.fallback_fixture;
const gateOperations = new Set([
  "deploy-release-gate",
  "queue-parent-claimed", "queue-parent-held", "queue-independent",
  "claim-parent-before-notice", "reject-held-claim-after-notice", "claim-independent-after-notice",
  "queue-retraction-claimed", "queue-retraction-held", "claim-retraction-before-notice", "reject-retraction-held-claim",
]);
const fixtureRegistryOperations = new Set(["fixture-deploy-registry", "fixture-block-notice-like", "fixture-reassess-parent"]);
const expectedTarget = (operation) => fixtureRegistryOperations.has(operation)
  ? fixture.registry_address
  : operation.startsWith("fixture-")
    ? fixture.release_gate_address
    : gateOperations.has(operation)
      ? manifest.release_gate.address
      : manifest.baseline_registry.address;
const preflight = (key) => {
  const docs = manifest.evidence_preflight[key] ?? [];
  assert.ok(docs.length > 0, `Missing ${key} evidence preflight`);
  return docs.map(({ url, identifier, samples, stable }) => {
    assert.equal(stable, true, `${key} digest must be stable`);
    assert.ok(samples.every((sample) => sample.status === 200 && sample.identifier_match), `${key} must pass all fresh HTTP and identifier checks`);
    assert.equal(new Set(samples.map((sample) => sample.canonical_digest)).size, 1, `${key} canonical digest must match across samples`);
    return {
      url,
      identifier,
      canonical_digest: samples[0].canonical_digest,
      samples: samples.length,
      all_http_200: true,
      all_identifier_matches: true,
    };
  });
};

const snapshot = {
  schema_version: "1.0",
  generated_at: new Date().toISOString(),
  network: manifest.network,
  accepted_registry: {
    address: manifest.baseline_registry.address,
    explorer: `https://explorer-studio.genlayer.com/address/${manifest.baseline_registry.address}`,
    source_sha256: manifest.baseline_registry.code_sha256,
  },
  release_gate: {
    address: manifest.release_gate.address,
    explorer: manifest.release_gate.explorer,
    registry_address: manifest.release_gate.registry_address,
    instructions: releaseGateState.instructions,
  },
  authentic_registry_state: {
    sources: [registryState.source, registryState.retraction_source].map((record) => ({ id: record.source_id, expected: record })),
    decisions: [registryState.parent, registryState.child, registryState.unrelated, registryState.retraction_parent, registryState.retraction_child].map((record) => ({ id: record.decision_id, expected: record })),
    notices: [
      { id: "N-000003", source_id: registryState.source.source_id, finding: "MATERIAL_CORRECTION" },
      { id: "N-000004", source_id: registryState.retraction_source.source_id, finding: "RETRACTION" },
    ],
  },
  authentic_retraction: {
    original_pmid: "29641633",
    notice_pmid: "29940049",
    doi: "10.11607/prd.476",
    notice_transaction: fixture ? manifest.retraction_case.notice_transaction : undefined,
    held_claim_rejection: manifest.operations.find((operation) => operation.operation === "reject-retraction-held-claim")?.hash,
    completed_claim: manifest.operations.find((operation) => operation.operation === "claim-retraction-before-notice")?.hash,
    preflight: preflight("retraction_notice"),
  },
  fixture_fallback: {
    label: fixture.label,
    reason: fixture.reason,
    registry_address: fixture.registry_address,
    registry_explorer: fixture.registry_explorer,
    release_gate_address: fixture.release_gate_address,
    release_gate_explorer: fixture.release_gate_explorer,
    final: fixture.final,
    instructions: [
      fixture.final.claimed,
      fixture.final.held,
      fixture.final.replacement,
      { instruction_id: "fixture-independent", status: "CLAIMED", decision_id: fixture.final.independent.decision_id },
    ],
  },
  evidence_preflight: {
    original: preflight("original"),
    correction_notice: preflight("correction_notice"),
    retraction_original: preflight("retraction_original"),
    retraction_notice: preflight("retraction_notice"),
    host_rejection: preflight("host_rejection"),
    caller_rejection: preflight("caller_rejection"),
  },
  transactions: manifest.operations.map((operation) => ({
    operation: operation.operation,
    hash: operation.hash,
    explorer: `https://explorer-studio.genlayer.com/tx/${operation.hash}`,
    to: expectedTarget(operation.operation),
    expected_status: "FINALIZED",
    expected_execution: operation.expected_rejection ? "ERROR" : "SUCCESS",
    expected_rejection: operation.expected_rejection,
    stage: operation.stage,
    ...(operation.semantic_outcome ? { semantic_outcome: operation.semantic_outcome } : {}),
  })),
};

await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, JSON.stringify(snapshot, null, 2) + "\n");
console.log(`Wrote ${path.relative(root, output)} with ${snapshot.transactions.length} finalized transactions.`);
