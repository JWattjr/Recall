import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionHashVariant } from "genlayer-js/types";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const snapshotPath = path.join(root, "deployments", "release-gate-v1-proof.json");
const verificationPath = path.join(root, ".data", "release-gate-v1-network-verification.json");
const proof = JSON.parse(await fs.readFile(snapshotPath, "utf8"));
assert.equal(proof.network.chain_id, 61999, "Network must be StudioNet 61999");
const client = createClient({ chain: studionet });
assert.equal(client.chain.id, 61999, "SDK selected the wrong GenLayer network");

// Honor StudioNet's per-IP limits; receipt lookups are at least ten seconds apart.
const originalFetch = globalThis.fetch.bind(globalThis);
let rpcTail = Promise.resolve();
let lastRpcAt = 0;
let lastReceiptAt = 0;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("https://studio.genlayer.com/api")) return originalFetch(input, init);
  let method = "";
  try { method = JSON.parse(String(init?.body ?? "{}")).method ?? ""; } catch { /* SDK-specific request */ }
  const isReceipt = ["eth_getTransactionReceipt", "eth_getTransactionByHash", "gen_getTransactionLifecycle"].includes(method);
  const turn = rpcTail.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, 2200 - (now - lastRpcAt), isReceipt ? 10000 - (now - lastReceiptAt) : 0);
    if (wait) await delay(wait);
    lastRpcAt = Date.now();
    if (isReceipt) lastReceiptAt = lastRpcAt;
  });
  rpcTail = turn.catch(() => undefined);
  await turn;
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  headers.set("User-Agent", "Mozilla/5.0 (compatible; RecallReleaseGate/1.0)");
  return originalFetch(input, { ...init, headers });
};

const output = { checked_at: new Date().toISOString(), network: proof.network, checks: {}, transactions: [], state: {}, failures: [] };
const checked = async (name, fn) => {
  try { await fn(); output.checks[name] = true; }
  catch (error) { output.checks[name] = false; output.failures.push({ check: name, message: error instanceof Error ? error.message : String(error) }); }
};
const codeSha = (source) => crypto.createHash("sha256").update(source.replaceAll("\r\n", "\n").trimEnd()).digest("hex");

await checked("accepted_registry_code", async () => {
  const deployed = await client.getContractCode(proof.accepted_registry.address);
  const local = await fs.readFile(path.join(root, "contracts", "evidence_retraction_registry.py"), "utf8");
  assert.equal(codeSha(deployed), proof.accepted_registry.source_sha256);
  assert.equal(codeSha(deployed), codeSha(local));
});
await checked("release_gate_code_and_registry_binding", async () => {
  const [deployed, local] = await Promise.all([
    client.getContractCode(proof.release_gate.address),
    fs.readFile(path.join(root, "contracts", "release_gate.py"), "utf8"),
  ]);
  assert.equal(codeSha(deployed), codeSha(local));
  const registry = await client.readContract({ address: proof.release_gate.address, functionName: "get_registry_address", args: [], jsonSafeReturn: true, transactionHashVariant: TransactionHashVariant.LATEST_FINAL });
  assert.equal(String(registry).toLowerCase(), proof.release_gate.registry_address.toLowerCase());
  output.state.release_gate_registry = String(registry);
});
await checked("fixture_contract_sources", async () => {
  const [gate, registry, gateLocal, registryLocal] = await Promise.all([
    client.getContractCode(proof.fixture_fallback.release_gate_address),
    client.getContractCode(proof.fixture_fallback.registry_address),
    fs.readFile(path.join(root, "contracts", "release_gate.py"), "utf8"),
    fs.readFile(path.join(root, "contracts", "release_gate_fixture_registry.py"), "utf8"),
  ]);
  assert.equal(codeSha(gate), codeSha(gateLocal));
  assert.equal(codeSha(registry), codeSha(registryLocal));
});

// Receipts are verified sequentially, without resubmitting any operation.
for (const [transactionIndex, entry] of proof.transactions.entries()) {
  await checked(`tx:${entry.operation}`, async () => {
    const receipt = await client.getTransaction({ hash: entry.hash });
    const leader = receipt.consensus_data?.leader_receipt?.[0];
    const rawExecution = String(leader?.execution_result ?? receipt.txExecutionResultName ?? "UNKNOWN").toUpperCase();
    const succeeded = ["SUCCESS", "FINISHED_WITH_RETURN"].includes(rawExecution) || String(receipt.txExecutionResultName).toUpperCase() === "FINISHED_WITH_RETURN";
    const execution = succeeded ? "SUCCESS" : rawExecution.includes("ERROR") || rawExecution.includes("FAIL") ? "ERROR" : rawExecution;
    output.transactions.push({ operation: entry.operation, hash: entry.hash, status: receipt.statusName, execution, to: receipt.to_address, explorer: entry.explorer });
    assert.equal(receipt.statusName, entry.expected_status);
    assert.equal(execution, entry.expected_execution);
    assert.equal(String(receipt.to_address).toLowerCase(), entry.to.toLowerCase());
  });
  await delay(10100);
  if ((transactionIndex + 1) % 5 === 0 || transactionIndex + 1 === proof.transactions.length)
    console.log(`StudioNet receipt verification: ${transactionIndex + 1}/${proof.transactions.length}`);
}

const read = (address, functionName, args = []) => client.readContract({
  address,
  functionName,
  args,
  jsonSafeReturn: true,
  transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
});
const deepEqualRead = async (name, address, method, id, expected) => checked(name, async () => {
  const actual = await read(address, method, [id]);
  assert.deepEqual(actual, expected);
  output.state[name] = actual;
});

for (const source of proof.authentic_registry_state.sources)
  await deepEqualRead(`source:${source.id}`, proof.accepted_registry.address, "get_source", source.id, source.expected);
for (const decision of proof.authentic_registry_state.decisions)
  await deepEqualRead(`decision:${decision.id}`, proof.accepted_registry.address, "get_decision", decision.id, decision.expected);
for (const notice of proof.authentic_registry_state.notices) {
  await checked(`notice:${notice.id}`, async () => {
    const actual = await read(proof.accepted_registry.address, "get_notice", [notice.id]);
    assert.equal(actual.notice_id, notice.id);
    assert.equal(actual.source_id, notice.source_id);
    assert.equal(actual.finding, notice.finding);
    assert.equal(actual.status, "APPLIED");
    assert.equal(actual.identifier_match, true);
    output.state[`notice:${notice.id}`] = actual;
  });
}

for (const instruction of proof.release_gate.instructions) {
  await checked(`instruction:${instruction.instruction_id}`, async () => {
    const actual = await read(proof.release_gate.address, "get_instruction", [instruction.instruction_id]);
    assert.deepEqual(actual, instruction);
    const preview = await read(proof.release_gate.address, "preview_release", [instruction.instruction_id]);
    if (instruction.status === "QUEUED") assert.equal(preview.eligible, false, "A blocked/stale queued instruction must remain ineligible");
    else assert.equal(preview.eligible, false, "A completed instruction cannot be claimed again");
    output.state[`instruction:${instruction.instruction_id}`] = { instruction: actual, preview };
  });
}

for (const instruction of proof.fixture_fallback.instructions) {
  await checked(`fixture-instruction:${instruction.instruction_id}`, async () => {
    const actual = await read(proof.fixture_fallback.release_gate_address, "get_instruction", [instruction.instruction_id]);
    assert.equal(actual.instruction_id, instruction.instruction_id);
    assert.equal(actual.status, instruction.status);
    if (instruction.decision_id) assert.equal(actual.decision_id, instruction.decision_id);
    output.state[`fixture-instruction:${instruction.instruction_id}`] = actual;
  });
}
for (const key of ["parent", "child", "independent"]) {
  const expected = proof.fixture_fallback.final[key];
  await checked(`fixture-decision:${key}`, async () => {
    const actual = await read(proof.fixture_fallback.registry_address, "get_decision", [expected.decision_id]);
    for (const field of ["decision_id", "status", "version", "authorization_enabled", "last_validity", "owner"])
      if (expected[field] !== undefined) assert.equal(actual[field], expected[field], `${key}.${field}`);
    output.state[`fixture-decision:${key}`] = actual;
  });
}
await checked("fixture-replacement-entitlement-consumed-once", async () => {
  const expected = proof.fixture_fallback.final.tranche;
  const actual = await read(proof.fixture_fallback.release_gate_address, "get_entitlement", [expected.grant_id, expected.tranche_id]);
  assert.equal(actual.consumed, true);
  assert.equal(actual.current_instruction_id, "fixture-replacement");
  assert.equal(actual.owner, expected.owner);
  output.state.fixture_replacement_entitlement = actual;
});

await fs.mkdir(path.dirname(verificationPath), { recursive: true });
await fs.writeFile(verificationPath, JSON.stringify(output, null, 2) + "\n");
console.log(JSON.stringify({ checked_at: output.checked_at, checks: output.checks, transaction_count: output.transactions.length, failures: output.failures, verification_snapshot: path.relative(root, verificationPath) }, null, 2));
if (output.failures.length) process.exitCode = 1;
