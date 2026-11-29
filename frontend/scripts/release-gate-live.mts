import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { getAddress, keccak256, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { TransactionHashVariant } from "genlayer-js/types";
import * as caseModule from "../src/lib/case";
import * as networkModule from "../src/lib/network";
import type { Provider } from "../src/lib/network";

const caseExports = (caseModule as any).default ?? caseModule;
const networkExports = (networkModule as any).default ?? networkModule;
const { CONTRACT } = caseExports as { CONTRACT: string };
const { deployContractWithEstimatedFees, readClient, submitContractWrite } = networkExports as {
  deployContractWithEstimatedFees: typeof import("../src/lib/network").deployContractWithEstimatedFees;
  readClient: typeof import("../src/lib/network").readClient;
  submitContractWrite: typeof import("../src/lib/network").submitContractWrite;
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dataDir = path.join(root, ".data", "release-gate-v1");
const keyFile = path.join(dataDir, "test-keys.json");
const manifestFile = path.join(dataDir, "manifest.json");
const receiptDir = path.join(dataDir, "receipts");
const python = process.env.RECALL_PYTHON ?? path.resolve(root, ".venv/Scripts/python.exe");
const registry = CONTRACT as Address;
const chainId = 61999;
const sourceId = "milestone-study-20261129";
const parentId = "milestone-parent-20261129";
const childId = "milestone-child-20261129";
const independentId = "milestone-independent-20261129";
const retractionSourceId = "milestone-retraction-study-20261129";
const retractionParentId = "milestone-retraction-parent-20261129";
const retractionChildId = "milestone-retraction-child-20261129";
const hostPolicySourceId = "milestone-host-policy-study-20261129";
const gateIdPrefix = "milestone";
const originalUrl = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:28664264%20AND%20SRC:MED&resultType=core&format=json";
const correctionUrl = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29294252%20AND%20SRC:MED&resultType=core&format=json";
const retractionOriginalUrl = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29641633%20AND%20SRC:MED&resultType=core&format=json";
const retractionNoticeUrl = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29940049%20AND%20SRC:MED&resultType=core&format=json";
const ncbiCorrectionUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=29294252&retmode=text&rettype=medline";
const independentSourceId = "report-unrelated";
const expectedRegistrySha = "fd2d74310d6b59fe58b0a05c8139b143c54436e7dbe98772636855d38590676c";
const sourceCode = (await fs.readFile(path.join(root, "contracts/release_gate.py"), "utf8")).replaceAll("\r\n", "\n").trimEnd();
const minWait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const executionSucceeded = (value: unknown) => ["SUCCESS", "FINISHED_WITH_RETURN"].includes(String(value).toUpperCase());
const receiptHashes = new Set<string>();
let liveManifest: PersistedManifest;
let activeOperation = "setup";
let activeSigner = "owner";
let activeExpectedReject = false;

await fs.mkdir(receiptDir, { recursive: true });

// Pace every Studio RPC call globally for this runner. Consensus receipts are
// polled no faster than every 10 seconds. Every request carries an operator UA.
const nativeFetch = globalThis.fetch.bind(globalThis);
let rpcTail = Promise.resolve();
let lastRpcAt = 0;
let lastReceiptPollAt = 0;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("https://studio.genlayer.com/api")) return nativeFetch(input, init);
  let method = "";
  try { method = JSON.parse(String(init?.body ?? "{}")).method ?? ""; } catch { /* other transport */ }
  const receiptPoll = ["eth_getTransactionReceipt", "eth_getTransactionByHash", "gen_getTransactionLifecycle"].includes(method);
  const turn = rpcTail.then(async () => {
    const now = Date.now();
    const delay = Math.max(0, 2200 - (now - lastRpcAt), receiptPoll ? 10000 - (now - lastReceiptPollAt) : 0);
    if (delay) await minWait(delay);
    lastRpcAt = Date.now();
    if (receiptPoll) lastReceiptPollAt = lastRpcAt;
  });
  rpcTail = turn.catch(() => undefined);
  await turn;
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  headers.set("User-Agent", "Mozilla/5.0 (compatible; RecallReleaseGate/1.0)");
  return nativeFetch(input, { ...init, headers });
};

type PersistedManifest = {
  [key: string]: any;
  schema_version: "1.0";
  created_at: string;
  network: { name: string; chain_id: number; rpc: string };
  baseline_registry: { address: string; code_sha256: string; verified: boolean; capacity_probe: Record<string, unknown> };
  participants: Array<{ role: string; address: string }>;
  evidence_preflight: Record<string, unknown>;
  operations: Array<Record<string, any>>;
  final_state?: Record<string, unknown>;
  fallback_fixture?: Record<string, unknown>;
};

async function saveManifest() {
  const temp = `${manifestFile}.tmp`;
  await fs.writeFile(temp, JSON.stringify(liveManifest, null, 2) + "\n", { mode: 0o600 });
  await fs.rename(temp, manifestFile);
}

let secrets: Record<string, Hex>;
try {
  secrets = JSON.parse(await fs.readFile(keyFile, "utf8")) as Record<string, Hex>;
} catch {
  secrets = { owner: generatePrivateKey(), recipient: generatePrivateKey(), attacker: generatePrivateKey() };
  const temp = `${keyFile}.tmp`;
  await fs.writeFile(temp, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  await fs.rename(temp, keyFile);
}
const accounts = Object.fromEntries(Object.entries(secrets).map(([role, key]) => [role, privateKeyToAccount(key)])) as Record<string, ReturnType<typeof privateKeyToAccount>>;
let previousRun: PersistedManifest | undefined;
try { previousRun = JSON.parse(await fs.readFile(manifestFile, "utf8")) as PersistedManifest; } catch { /* new proof */ }

const memoryStorage = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => memoryStorage.get(key) ?? null,
  setItem: (key: string, value: string) => { memoryStorage.set(key, value); },
  removeItem: (key: string) => { memoryStorage.delete(key); },
  clear: () => memoryStorage.clear(),
};

async function rpc(method: string, params: unknown[] = []) {
  const response = await globalThis.fetch("https://studio.genlayer.com/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
  });
  const body = await response.json() as { result?: unknown; error?: { message?: string; data?: unknown } };
  if (!response.ok || body.error) throw new Error(`${method}: ${body.error?.message ?? response.statusText}`);
  return body.result;
}

async function markBroadcast(hash: string, rawHash: string, tx: Record<string, string>) {
  if (receiptHashes.has(hash)) return;
  receiptHashes.add(hash);
  const entry = {
    operation: activeOperation,
    signer: activeSigner,
    expected_rejection: activeExpectedReject,
    hash,
    signed_envelope_hash: rawHash,
    status: "SUBMITTED",
    stage: "submitted; awaiting finalized GenLayer receipt",
    submitted_at: new Date().toISOString(),
    transaction_to: tx.to,
  };
  liveManifest.operations.push(entry);
  await saveManifest();
}

function buildProvider() : Provider {
  return {
    request: async ({ method, params }) => {
      if (method === "eth_accounts" || method === "eth_requestAccounts") return [getAddress(accounts[activeSigner].address)];
      if (method === "eth_chainId") return `0x${chainId.toString(16)}`;
      if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
      if (method === "eth_sendTransaction") {
        const tx = (params as Array<Record<string, string>>)[0];
        const account = accounts[activeSigner];
        const serialized = await account.signTransaction({
          type: "legacy",
          chainId,
          nonce: Number(BigInt(tx.nonce)),
          gas: BigInt(tx.gas),
          gasPrice: BigInt(tx.gasPrice ?? "0x0"),
          to: tx.to as Address,
          value: BigInt(tx.value ?? "0x0"),
          data: (tx.data ?? "0x") as Hex,
        });
        const expectedHash = keccak256(serialized);
        await markBroadcast(expectedHash, expectedHash, tx);
        const result = await rpc("eth_sendRawTransaction", [serialized]);
        if (typeof result !== "string" || !/^0x[0-9a-f]{64}$/i.test(result)) throw new Error("Studio returned an invalid transaction hash.");
        if (result.toLowerCase() !== expectedHash.toLowerCase()) throw new Error("Studio transaction hash did not match the signed envelope; saved hash retained for resume.");
        return result;
      }
      throw new Error(`Unsupported test EIP-1193 method: ${method}`);
    },
    on: () => undefined,
    removeListener: () => undefined,
  };
}

const provider = buildProvider();
(globalThis as any).window = { ethereum: provider, localStorage };
(globalThis as any).localStorage = localStorage;

async function preflight(urls: string[], identifier: string) {
  const result = await new Promise<any>((resolve, reject) => {
    const child = spawn(python, [path.join(root, "scripts/evidence_preflight.py")], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    child.stdout.on("data", (data) => { stdout += String(data); });
    child.stderr.on("data", () => undefined);
    child.on("error", () => reject(new Error("Evidence preflight runner could not start.")));
    child.on("close", (code) => {
      try {
        const parsed = JSON.parse(stdout);
        if (code !== 0 || !parsed.passed) reject(new Error(parsed.error ?? "Evidence preflight failed."));
        else resolve(parsed);
      } catch { reject(new Error("Evidence preflight returned invalid output.")); }
    });
    child.stdin.end(JSON.stringify({ urls, identifier }));
  });
  return result;
}

const canResumePrevious = !!previousRun?.participants?.some((p) => p.address.toLowerCase() === accounts.owner.address.toLowerCase())
  && previousRun?.baseline_registry?.address?.toLowerCase() === registry.toLowerCase();
const originalPreflight = canResumePrevious && previousRun?.evidence_preflight?.passes
  ? { documents: previousRun.evidence_preflight.original }
  : await preflight([originalUrl], "10.1007/s12687-017-0310-z");
const noticePreflight = canResumePrevious && previousRun?.evidence_preflight?.passes
  ? { documents: previousRun.evidence_preflight.correction_notice }
  : await preflight([correctionUrl], "10.1007/s12687-017-0310-z");
const retractionOriginalPreflight = canResumePrevious && previousRun?.evidence_preflight?.retraction_original
  ? { documents: previousRun.evidence_preflight.retraction_original }
  : await preflight([retractionOriginalUrl], "10.11607/prd.476");
const retractionNoticePreflight = canResumePrevious && previousRun?.evidence_preflight?.retraction_notice
  ? { documents: previousRun.evidence_preflight.retraction_notice }
  : await preflight([retractionNoticeUrl], "10.11607/prd.476");
const client = readClient();
if (client.chain.id !== chainId) throw new Error(`SDK selected wrong chain ${client.chain.id}; expected ${chainId}.`);

let deployedCode = "";
let deployCodeCheck: Record<string, unknown>;
try { deployedCode = await client.getContractCode(registry); } catch { /* handled in explicit check */ }
const normalizedRegistryCode = deployedCode.replaceAll("\r\n", "\n").trimEnd();
const deployedRegistrySha = createHash("sha256").update(normalizedRegistryCode).digest("hex");
const localRegistryCode = (await fs.readFile(path.join(root, "contracts/evidence_retraction_registry.py"), "utf8")).replaceAll("\r\n", "\n").trimEnd();
const localRegistrySha = createHash("sha256").update(localRegistryCode).digest("hex");
deployCodeCheck = { address: registry, chain_id: client.chain.id, deployed_sha256: deployedRegistrySha, expected_baseline_sha256: expectedRegistrySha, source_equal: normalizedRegistryCode === localRegistryCode, verified: deployedRegistrySha === expectedRegistrySha && deployedRegistrySha === localRegistrySha };
if (!deployCodeCheck.verified) throw new Error(`Accepted registry code or chain mismatch: ${JSON.stringify(deployCodeCheck)}`);

const capacityProbe: Record<string, any> = {
  known_case_reads: {},
  candidate_ids_absent: {},
  quota_readability: "The accepted registry exposes no global source/decision counters; fresh test account is isolated and per-registrant limits are 12 sources / 24 decisions.",
};
for (const id of ["report-a", "report-unrelated", "correction-study-doi", "grant-study-20261004", "mri-study-20261004"]) {
  try { await client.readContract({ address: registry, functionName: "get_source", args: [id], jsonSafeReturn: true, transactionHashVariant: TransactionHashVariant.LATEST_FINAL }); capacityProbe.known_case_reads[id] = "present"; }
  catch { capacityProbe.known_case_reads[id] = "not found or unavailable"; }
}
for (const id of [sourceId, retractionSourceId, hostPolicySourceId]) {
  let present = false;
  try { await client.readContract({ address: registry, functionName: "get_source", args: [id], jsonSafeReturn: true, transactionHashVariant: TransactionHashVariant.LATEST_FINAL }); present = true; }
  catch (error) {
    const detail = String(error).toLowerCase();
    if (!detail.includes("not_found") && !detail.includes("not found") && !detail.includes("execution failed")) throw new Error(`Could not confirm fresh ID ${id} is absent: ${String(error)}`);
    if (detail.includes("execution failed")) capacityProbe.candidate_probe_note = "Studio gen_call reports absent IDs as execution failed without a NOT_FOUND payload; no registry listing/counter endpoint is exposed.";
  }
  const registrationOperation = id === sourceId ? "register-source" : id === retractionSourceId ? "register-retraction-source" : "register-host-policy-source";
  const alreadyRegisteredByThisRun = canResumePrevious && previousRun?.operations.some((op) => op.operation === registrationOperation && op.status === "FINALIZED");
  if (present && !alreadyRegisteredByThisRun) throw new Error(`Fresh source ID ${id} already exists outside this resumable run.`);
  capacityProbe.candidate_ids_absent[id] = !present;
}
const reassessmentHistory = await client.readContract({ address: registry, functionName: "get_history", args: [], jsonSafeReturn: true, transactionHashVariant: TransactionHashVariant.LATEST_FINAL });
capacityProbe.public_history_readable = !!reassessmentHistory;

liveManifest = {
  schema_version: "1.0",
  created_at: new Date().toISOString(),
  network: { name: "GenLayer StudioNet", chain_id: chainId, rpc: "https://studio.genlayer.com/api" },
  baseline_registry: { address: registry, code_sha256: deployedRegistrySha, verified: true, capacity_probe: capacityProbe },
  participants: Object.entries(accounts).map(([role, account]) => ({ role, address: getAddress(account.address) })),
  evidence_preflight: {
    original: originalPreflight.documents,
    correction_notice: noticePreflight.documents,
    retraction_original: retractionOriginalPreflight.documents,
    retraction_notice: retractionNoticePreflight.documents,
    passes: true,
    samples_per_url: 3,
  },
  operations: canResumePrevious ? previousRun!.operations : [],
  after_notice: canResumePrevious ? previousRun?.after_notice : undefined,
  after_reassessment: canResumePrevious ? previousRun?.after_reassessment : undefined,
  retraction_case: canResumePrevious ? previousRun?.retraction_case : undefined,
  final_state: canResumePrevious ? previousRun?.final_state : undefined,
  release_gate: canResumePrevious ? previousRun?.release_gate : undefined,
  fallback_fixture: canResumePrevious ? previousRun?.fallback_fixture : undefined,
};
if (!canResumePrevious) liveManifest.operations = [];
for (const entry of liveManifest.operations) {
  if (entry.status !== "FINALIZED") continue;
  entry.stage = executionSucceeded(entry.execution)
    ? "executed in finalized consensus"
    : "rejected in finalized execution";
}
await saveManifest();

async function fundTestAccounts() {
  for (const [role, account] of Object.entries(accounts)) {
    const address = getAddress(account.address);
    const existing = await rpc("eth_getBalance", [address, "latest"]);
    if (BigInt(String(existing)) >= 500000000000000000n) continue;
    await rpc("sim_fundAccount", [address, "500000000000000000"]);
    await minWait(2200);
    const funded = await rpc("eth_getBalance", [address, "latest"]);
    if (BigInt(String(funded)) < 500000000000000000n) throw new Error(`Faucet did not fund the ${role} test account to 0.5 GEN.`);
  }
}

async function waitFinal(operation: string, hash: string): Promise<any> {
  const entry = liveManifest.operations.find((op) => op.hash === hash);
  if (!entry) throw new Error(`Persisted transaction ${hash} is absent from the manifest.`);
  const receiptFile = path.join(receiptDir, `${hash}.json`);
  let receipt: any;
  for (let poll = 0; poll < 180; poll++) {
    await minWait(10000);
    try {
      receipt = await client.getTransaction({ hash: hash as Parameters<typeof client.getTransaction>[0]["hash"] });
    } catch (error) {
      entry.last_poll_error = error instanceof Error ? error.message : String(error);
      entry.updated_at = new Date().toISOString();
      await saveManifest();
      continue;
    }
    const leader = receipt.consensus_data?.leader_receipt?.[0];
    entry.status = receipt.statusName ?? String(receipt.status ?? "UNKNOWN");
    entry.execution = leader?.execution_result ?? receipt.txExecutionResultName ?? "UNKNOWN";
    entry.consensus = receipt.resultName ?? receipt.result ?? "UNKNOWN";
    entry.leader_result_status = leader?.result?.status ?? null;
    if (leader?.result?.raw) entry.leader_error = Buffer.from(leader.result.raw, "base64").subarray(1).toString("utf8").slice(0, 600);
    entry.updated_at = new Date().toISOString();
    await fs.writeFile(receiptFile, JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600 });
    await saveManifest();
    if (entry.status === "FINALIZED") break;
    if (entry.status === "ERROR" || entry.status === "REJECTED") break;
  }
  if (!receipt || (entry.status !== "FINALIZED" && entry.status !== "ERROR" && entry.status !== "REJECTED")) {
    entry.stage = "still pending after 30 minutes; saved transaction ID retained for same-ID resume";
    await saveManifest();
    throw new Error(`${operation} remains unresolved. Resume this same hash ${hash}; do not resubmit.`);
  }
  entry.stage = entry.status === "FINALIZED" && executionSucceeded(entry.execution)
    ? "executed in finalized consensus"
    : entry.status === "FINALIZED" ? "rejected in finalized execution" : `not finalized (${entry.status})`;
  await saveManifest();
  console.log(JSON.stringify({ event: "finalized", operation, hash, status: entry.status, execution: entry.execution, consensus: entry.consensus }));
  return { entry, receipt };
}

async function runWrite(name: string, method: string, args: Array<string | number | bigint>, options: { signer?: string; address?: Address; expectReject?: boolean } = {}) {
  const existing = liveManifest.operations.find((op) => op.operation === name);
  if (existing?.hash) {
    if (existing.status === "FINALIZED") return existing;
    await waitFinal(name, existing.hash);
    return existing;
  }
  activeOperation = name;
  activeSigner = options.signer ?? "owner";
  activeExpectedReject = options.expectReject ?? false;
  const account = accounts[activeSigner];
  if (!account) throw new Error(`No scripted signer named ${activeSigner}.`);
  const address = options.address ?? registry;
  let hash: string;
  try {
    hash = await submitContractWrite(getAddress(account.address), address, method, args.map((v) => typeof v === "bigint" ? v.toString() : v), provider);
  } catch (error) {
    const submitted = liveManifest.operations.find((op) => op.operation === name);
    if (submitted?.hash) {
      await waitFinal(name, submitted.hash);
      return submitted;
    }
    throw new Error(`${name} failed before a transaction hash was accepted: ${error instanceof Error ? error.message : String(error)}`);
  } finally { activeOperation = "setup"; activeExpectedReject = false; }
  const entry = liveManifest.operations.find((op) => op.hash === hash);
  if (!entry) throw new Error(`SDK returned ${hash} but the EIP-1193 provider did not persist it before polling.`);
  const { entry: finalized } = await waitFinal(name, hash);
  if (options.expectReject) {
    const consensus = String(finalized.consensus).toUpperCase();
    const majorityDisagree = consensus.includes("DISAGREE") || Number(consensus) === 6;
    if (finalized.status !== "FINALIZED" || executionSucceeded(finalized.execution) || majorityDisagree || finalized.leader_result_status !== "rollback") {
      throw new Error(`${name} did not finalize as the expected majority-agreed rollback.`);
    }
  } else if (finalized.status !== "FINALIZED" || !executionSucceeded(finalized.execution)) {
    const retryableLlm = ["submit_notice", "reassess_decision"].includes(method)
      && finalized.status === "FINALIZED"
      && (String(finalized.consensus).toUpperCase().includes("DISAGREE") || Number(finalized.consensus) === 6 || /LLM_ERROR|invalid .*consensus|malformed/i.test(String(finalized.leader_error ?? "")));
    if (!retryableLlm) throw new Error(`${name} did not execute successfully in finalized consensus.`);
  }
  return finalized;
}

async function readRecord(address: Address, method: string, args: any[]) {
  return readClient().readContract({ address, functionName: method as any, args, jsonSafeReturn: true, transactionHashVariant: TransactionHashVariant.LATEST_FINAL });
}

function contains(opName: string) { return liveManifest.operations.some((op) => op.operation === opName && op.status === "FINALIZED"); }

async function deployOnce(name: string, code: string, args: Array<string | bigint>, providerMethod: string): Promise<Address> {
  let deployment = liveManifest.operations.find((op) => op.operation === name);
  if (!deployment?.hash) {
    activeOperation = name;
    activeSigner = "owner";
    try { await deployContractWithEstimatedFees(getAddress(accounts.owner.address), code, args, provider, providerMethod); }
    finally { activeOperation = "setup"; }
    deployment = liveManifest.operations.find((op) => op.operation === name);
  }
  if (!deployment?.hash) throw new Error(`${name} transaction hash was not persisted before SDK receipt polling.`);
  const { entry: final, receipt } = deployment.status === "FINALIZED"
    ? { entry: deployment, receipt: await client.getTransaction({ hash: deployment.hash as Parameters<typeof client.getTransaction>[0]["hash"] }) }
    : await waitFinal(name, deployment.hash);
  if (final.status !== "FINALIZED" || !executionSucceeded(final.execution)) throw new Error(`${name} did not finalize successfully.`);
  const leader: any = receipt?.consensus_data?.leader_receipt?.[0];
  const address = (receipt?.to_address ?? receipt?.toAddress ?? leader?.result?.payload?.readable?.match(/0x[0-9a-fA-F]{40}/)?.[0]) as Address | undefined;
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(`${name} finalized without an extractable contract address.`);
  final.contract_address = address;
  await saveManifest();
  return address;
}

await fundTestAccounts();

// The fresh, bounded evidence case is added only after exact-URL preflight,
// baseline bytecode verification and capacity probes have completed.
if (!contains("register-source")) await runWrite("register-source", "register_source", [sourceId, originalUrl, "Europe PMC indexed original study; synthetic grant fixture", "10.1007/s12687-017-0310-z", "[]"]);
if (!contains("register-parent")) await runWrite("register-parent", "register_decision", [parentId, "Synthetic grant authorization to use reported findings from DOI 10.1007/s12687-017-0310-z pending correction review.", JSON.stringify([sourceId]), "[]"]);
if (!contains("register-child")) await runWrite("register-child", "register_decision", [childId, "Synthetic downstream research grant decision dependent on milestone-parent-20261129 remaining active.", "[]", JSON.stringify([parentId])]);
if (!contains("register-independent")) await runWrite("register-independent", "register_decision", [independentId, "Synthetic unrelated evidence-governance grant decision based on COPE retraction guidance.", JSON.stringify([independentSourceId]), "[]"]);
if (!contains("register-retraction-source")) await runWrite("register-retraction-source", "register_source", [retractionSourceId, retractionOriginalUrl, "Europe PMC indexed original study; synthetic grant fixture", "10.11607/prd.476", "[]"]);
if (!contains("register-retraction-parent")) await runWrite("register-retraction-parent", "register_decision", [retractionParentId, "Synthetic grant authorization to use reported findings from DOI 10.11607/prd.476 pending publisher retraction review.", JSON.stringify([retractionSourceId]), "[]"]);
if (!contains("register-retraction-child")) await runWrite("register-retraction-child", "register_decision", [retractionChildId, "Synthetic downstream authorization dependent on milestone-retraction-parent-20261129 remaining active.", "[]", JSON.stringify([retractionParentId])]);
if (!contains("register-host-policy-source")) await runWrite("register-host-policy-source", "register_source", [hostPolicySourceId, originalUrl, "Europe PMC indexed study; narrow-host rejection fixture", "10.1007/s12687-017-0310-z", JSON.stringify(["eutils.ncbi.nlm.nih.gov"])]);

// Repeat both negative-path checks only after off-chain canonicalization and
// identifier checks of the exact submitted URLs. The host-policy source has a
// deliberately narrow Eutils-only allowlist while its EBI notice is authentic.
async function preflightRejectedReference(field: string, url: string) {
  const checked = await preflight([url], "10.1007/s12687-017-0310-z");
  liveManifest.evidence_preflight[field] = checked.documents;
  await saveManifest();
}
await preflightRejectedReference("host_rejection", correctionUrl);
if (!contains("reject-unauthorized-host-preflighted")) await runWrite("reject-unauthorized-host-preflighted", "submit_notice", [hostPolicySourceId, 1, JSON.stringify([correctionUrl])], { expectReject: true });
await preflightRejectedReference("caller_rejection", ncbiCorrectionUrl);
if (!contains("reject-unauthorized-caller-preflighted")) await runWrite("reject-unauthorized-caller-preflighted", "submit_notice", [hostPolicySourceId, 1, JSON.stringify([ncbiCorrectionUrl])], { signer: "attacker", expectReject: true });

// Deploy the new consumer through the same GenLayerJS 2.0.0 app helper used by
// the browser and with its fee distribution multiplied by ten.
const gateAddress = await deployOnce("deploy-release-gate", sourceCode, [registry], "deployReleaseGate");
liveManifest.release_gate = { address: gateAddress, explorer: `https://explorer-studio.genlayer.com/address/${gateAddress}`, registry_address: registry };
await saveManifest();

const gateReadAddress = gateAddress as Address;
const ownerAddress = getAddress(accounts.owner.address);
const recipientAddress = getAddress(accounts.recipient.address);
const featured = ["milestone-claimed", "milestone-held", "milestone-independent", "milestone-retraction-claimed", "milestone-retraction-held"];

// Queue the initial parent tranches, claim one, then keep its complete history.
if (!contains("queue-parent-claimed")) await runWrite("queue-parent-claimed", "queue_release", ["milestone-claimed", "grant-study", "tranche-1", recipientAddress, parentId, 1, "Synthetic first tranche; claim remains recorded after the correction notice."], { address: gateReadAddress });
if (!contains("queue-parent-held")) await runWrite("queue-parent-held", "queue_release", ["milestone-held", "grant-study", "tranche-2", recipientAddress, parentId, 1, "Synthetic second tranche; must stop if source evidence is corrected."], { address: gateReadAddress });
if (!contains("queue-independent")) await runWrite("queue-independent", "queue_release", ["milestone-independent", "grant-independent", "tranche-1", recipientAddress, independentId, 1, "Synthetic independent tranche backed by unrelated COPE guidance."], { address: gateReadAddress });
if (!contains("claim-parent-before-notice")) await runWrite("claim-parent-before-notice", "claim_release", ["milestone-claimed"], { signer: "recipient", address: gateReadAddress });

// Recheck both precise public URLs immediately before every submit_notice.
// The contract helper validates the same canonical form and identifier match.
async function freshPreflight() {
  const original = await preflight([originalUrl], "10.1007/s12687-017-0310-z");
  const notice = await preflight([correctionUrl], "10.1007/s12687-017-0310-z");
  const digests = [...original.documents, ...notice.documents].map((doc: any) => new Set(doc.samples.map((sample: any) => sample.canonical_digest)).size === 1);
  if (digests.some((same) => !same)) throw new Error("Canonical evidence digest was not stable across three fetches.");
  liveManifest.evidence_preflight = { ...liveManifest.evidence_preflight, original: original.documents, correction_notice: notice.documents, passes: true, checked_immediately_before_submit: true, samples_per_url: 3 };
  await saveManifest();
}

async function freshRetractionPreflight() {
  const original = await preflight([retractionOriginalUrl], "10.11607/prd.476");
  const notice = await preflight([retractionNoticeUrl], "10.11607/prd.476");
  const digests = [...original.documents, ...notice.documents].map((doc: any) => new Set(doc.samples.map((sample: any) => sample.canonical_digest)).size === 1);
  if (digests.some((same) => !same)) throw new Error("Retraction evidence digest was not stable across three fetches.");
  liveManifest.evidence_preflight = { ...liveManifest.evidence_preflight, retraction_original: original.documents, retraction_notice: notice.documents, retraction_checked_immediately_before_submit: true, samples_per_url: 3 };
  await saveManifest();
}

async function runRetractionNoticeTwice() {
  for (let attempt = 1; attempt <= 2; attempt++) {
    await freshRetractionPreflight();
    const entry = await runWrite(
      `retraction-notice-attempt-${attempt}`,
      "submit_notice",
      [retractionSourceId, 1, JSON.stringify([retractionNoticeUrl])],
    );
    const source = await readRecord(registry, "get_source", [retractionSourceId]) as any;
    entry.semantic_outcome = { source_version: source.version, source_status: source.status };
    await saveManifest();
    if (source.version === 2 && source.status === "RETRACTED") return entry;
    if (attempt < 2 && source.version === 1 && source.status === "ACTIVE") continue;
    liveManifest.fallback_fixture = {
      ...liveManifest.fallback_fixture,
      required: true,
      live_retraction_notice: { attempts: attempt, final_source_version: source.version, final_source_status: source.status },
      reason: `The fresh live retraction did not reach RETRACTED after ${attempt} finalized notice attempt(s); preserved attempts and fixture transition are reported separately.`,
      triggered_at: liveManifest.fallback_fixture?.triggered_at ?? new Date().toISOString(),
    };
    await saveManifest();
    return null;
  }
  return null;
}

async function runLlmWithTwoAttempts(label: string, method: string, args: Array<string | number | bigint>, beforeAttempt = freshPreflight) {
  let last: any;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const name = `${label}-attempt-${attempt}`;
    if (method === "submit_notice") await beforeAttempt();
    last = await runWrite(name, method, args);
    const result = liveManifest.operations.find((op) => op.operation === name);
    const consensus = String(result?.consensus ?? "").toUpperCase();
    const leaderResult = String(result?.execution ?? "").toUpperCase();
    if (result?.status === "FINALIZED" && executionSucceeded(leaderResult) && !consensus.includes("DISAGREE") && Number(consensus) !== 6) return result;
    const retryable = consensus.includes("DISAGREE") || Number(consensus) === 6 || /LLM_ERROR|invalid .*consensus|malformed/i.test(String(result?.leader_error ?? ""));
    if (!retryable) throw new Error(`Live ${label} failed for a non-retryable reason: ${String(result?.leader_error ?? result?.execution ?? "unknown")}`);
    if (attempt < 2) continue;
    liveManifest.fallback_fixture = {
      ...liveManifest.fallback_fixture,
      required: true,
      reason: `Live ${label} failed twice; transition must be demonstrated separately on a labeled fixture deployment.`,
      triggered_at: liveManifest.fallback_fixture?.triggered_at ?? new Date().toISOString(),
    };
    await saveManifest();
    return null;
  }
  return last;
}

// A second fresh source exercises the authentic retraction path without
// touching archived examples. Its held tranche remains unusable after the
// notice; a separate completed tranche and the unrelated branch stay intact.
if (!contains("queue-retraction-claimed")) await runWrite("queue-retraction-claimed", "queue_release", ["milestone-retraction-claimed", "grant-retraction", "tranche-1", recipientAddress, retractionParentId, 1, "Synthetic first retraction-case tranche; retained as completed history."], { address: gateReadAddress });
if (!contains("queue-retraction-held")) await runWrite("queue-retraction-held", "queue_release", ["milestone-retraction-held", "grant-retraction", "tranche-2", recipientAddress, retractionParentId, 1, "Synthetic second retraction-case tranche; must stop after the publisher retraction."], { address: gateReadAddress });
if (!contains("claim-retraction-before-notice")) await runWrite("claim-retraction-before-notice", "claim_release", ["milestone-retraction-claimed"], { signer: "recipient", address: gateReadAddress });
const retractionOk = await runRetractionNoticeTwice();
if (retractionOk) {
  const sourceAfterRetraction = await readRecord(registry, "get_source", [retractionSourceId]) as any;
  const parentAfterRetraction = await readRecord(registry, "get_decision", [retractionParentId]) as any;
  const childAfterRetraction = await readRecord(registry, "get_decision", [retractionChildId]) as any;
  const unrelatedAfterRetraction = await readRecord(registry, "get_decision", [independentId]) as any;
  const completedRetractionTranche = await readRecord(gateReadAddress, "get_instruction", ["milestone-retraction-claimed"]) as any;
  if (sourceAfterRetraction.version !== 2 || sourceAfterRetraction.status !== "RETRACTED") throw new Error("Authentic notice did not retract the fresh source at v2.");
  if (parentAfterRetraction.version !== 1 || parentAfterRetraction.status !== "BLOCKED_REASSESSMENT" || parentAfterRetraction.authorization_enabled !== false) throw new Error("Retraction did not block the parent without changing v1.");
  if (childAfterRetraction.version !== 1 || childAfterRetraction.status !== "BLOCKED_REASSESSMENT" || childAfterRetraction.authorization_enabled !== false) throw new Error("Retraction did not leave its child blocked at v1.");
  if (unrelatedAfterRetraction.status !== "ACTIVE" || completedRetractionTranche.status !== "CLAIMED") throw new Error("Retraction changed an unrelated decision or a completed tranche.");
  if (!contains("reject-retraction-held-claim")) await runWrite("reject-retraction-held-claim", "claim_release", ["milestone-retraction-held"], { signer: "recipient", address: gateReadAddress, expectReject: true });
  const heldAfterRetraction = await readRecord(gateReadAddress, "get_instruction", ["milestone-retraction-held"]) as any;
  const heldRetractionEntitlement = await readRecord(gateReadAddress, "get_entitlement", ["grant-retraction", "tranche-2"]) as any;
  if (heldAfterRetraction.status !== "QUEUED" || heldRetractionEntitlement.consumed !== false) throw new Error("Rejected post-retraction claim changed the held tranche.");
  liveManifest.retraction_case = {
    notice_transaction: liveManifest.operations.find((op) => op.operation === "retraction-notice-attempt-1")?.hash,
    source: sourceAfterRetraction,
    parent: parentAfterRetraction,
    child: childAfterRetraction,
    unrelated: unrelatedAfterRetraction,
    completed_instruction: completedRetractionTranche,
    held_instruction: heldAfterRetraction,
    held_entitlement: heldRetractionEntitlement,
  };
  await saveManifest();
}

const noticeOk = await runLlmWithTwoAttempts("correction-notice", "submit_notice", [sourceId, 1, JSON.stringify([correctionUrl])]);
if (noticeOk) {
  const sourceAfterNotice = await readRecord(registry, "get_source", [sourceId]) as any;
  const parentAfterNotice = await readRecord(registry, "get_decision", [parentId]) as any;
  const childAfterNotice = await readRecord(registry, "get_decision", [childId]) as any;
  const unrelatedAfterNotice = await readRecord(registry, "get_decision", [independentId]) as any;
  if (sourceAfterNotice.version !== 2 || sourceAfterNotice.status !== "CORRECTED") throw new Error("Finalized notice is not reflected in the source version.");
  if (parentAfterNotice.status !== "BLOCKED_REASSESSMENT" || parentAfterNotice.authorization_enabled !== false || parentAfterNotice.pre_block_version !== 1 || parentAfterNotice.pre_block_state?.status !== "ACTIVE") throw new Error("Notice did not preserve its v1 block lineage on the parent.");
  if (childAfterNotice.status !== "BLOCKED_REASSESSMENT" || childAfterNotice.version !== 1 || childAfterNotice.authorization_enabled !== false) throw new Error("Notice or later owner review changed the blocked child state.");
  if (unrelatedAfterNotice.status !== "ACTIVE") throw new Error("Unrelated decision was unexpectedly blocked.");
  liveManifest.after_notice = {
    notice_transaction: liveManifest.operations.find((op) => op.operation === "correction-notice-attempt-1")?.hash,
    source: sourceAfterNotice,
    parent: parentAfterNotice,
    child: childAfterNotice,
    unrelated: unrelatedAfterNotice,
    note: "The parent state shown may include a later reassessment. pre_block_version and pre_block_state preserve the unchanged-v1 notice block; the finalized reassessment history records subsequent versions separately.",
  };
  await saveManifest();
  if (!contains("reject-held-claim-after-notice")) await runWrite("reject-held-claim-after-notice", "claim_release", ["milestone-held"], { signer: "recipient", address: gateReadAddress, expectReject: true });
  const held = await readRecord(gateReadAddress, "get_instruction", ["milestone-held"]) as any;
  const heldEntitlement = await readRecord(gateReadAddress, "get_entitlement", ["grant-study", "tranche-2"]) as any;
  if (held.status !== "QUEUED" || heldEntitlement.consumed !== false) throw new Error("Rejected post-notice claim changed the held tranche.");
  if (!contains("claim-independent-after-notice")) await runWrite("claim-independent-after-notice", "claim_release", ["milestone-independent"], { signer: "recipient", address: gateReadAddress });
  const claimedBefore = await readRecord(gateReadAddress, "get_instruction", ["milestone-claimed"]) as any;
  if (claimedBefore.status !== "CLAIMED") throw new Error("Completed tranche was not preserved.");
  // A successful transaction can still return UNSUPPORTED. Record that semantic
  // result, then make one distinct reassessment using the corrected publication
  // itself as current evidence. Never treat an executed-but-unsupported review
  // as an authorization recovery.
  await runWrite("owner-reassessment-attempt-1", "reassess_decision", [parentId, 1, JSON.stringify([independentSourceId]), "[]"]);
  let parentAfterReview = await readRecord(registry, "get_decision", [parentId]) as any;
  let reassessmentSupported = parentAfterReview.status === "ACTIVE" && parentAfterReview.last_validity === "SUPPORTED";
  const firstReview = liveManifest.operations.find((op) => op.operation === "owner-reassessment-attempt-1");
  if (firstReview) firstReview.semantic_outcome = { version: parentAfterReview.version, status: parentAfterReview.status, validity: parentAfterReview.last_validity };
  await saveManifest();

  if (!reassessmentSupported) {
    const currentVersion = Number(parentAfterReview.version);
    const secondReview = await runWrite(
      "owner-reassessment-attempt-2",
      "reassess_decision",
      [parentId, currentVersion, JSON.stringify([sourceId]), "[]"],
    );
    parentAfterReview = await readRecord(registry, "get_decision", [parentId]) as any;
    reassessmentSupported = parentAfterReview.status === "ACTIVE" && parentAfterReview.last_validity === "SUPPORTED";
    secondReview.semantic_outcome = { version: parentAfterReview.version, status: parentAfterReview.status, validity: parentAfterReview.last_validity };
    await saveManifest();
    if (!reassessmentSupported) {
      liveManifest.fallback_fixture = {
        ...liveManifest.fallback_fixture,
        required: true,
        reason: "Two live owner reassessments completed without SUPPORTED: the independent COPE source did not support the original grant purpose, and the correction notice did not by itself support restored use of the reported findings. The full successful recovery is therefore shown only on a separately labeled deterministic fixture deployment.",
        failed_live_reassessment_versions: [firstReview?.semantic_outcome?.version ?? 2, secondReview.semantic_outcome.version],
        triggered_at: liveManifest.fallback_fixture?.triggered_at ?? new Date().toISOString(),
      };
      await saveManifest();
    }
  }

  if (reassessmentSupported) {
    const childAfterReview = await readRecord(registry, "get_decision", [childId]) as any;
    if (parentAfterReview.version <= 1 || parentAfterReview.status !== "ACTIVE" || parentAfterReview.last_validity !== "SUPPORTED") throw new Error("Owner reassessment did not restore the parent as SUPPORTED at a new version.");
    if (childAfterReview.status !== "BLOCKED_REASSESSMENT") throw new Error("Parent recovery unexpectedly reactivated its child.");
    liveManifest.after_reassessment = { parent: parentAfterReview, child: childAfterReview };
    await saveManifest();
    if (!contains("reject-stale-parent-instruction")) await runWrite("reject-stale-parent-instruction", "claim_release", ["milestone-held"], { signer: "recipient", address: gateReadAddress, expectReject: true });
    if (!contains("queue-parent-replacement")) await runWrite("queue-parent-replacement", "queue_release", ["milestone-replacement", "grant-study", "tranche-2", recipientAddress, parentId, parentAfterReview.version, `Replacement at SUPPORTED parent decision v${parentAfterReview.version}.`], { address: gateReadAddress });
    if (!contains("claim-parent-replacement")) await runWrite("claim-parent-replacement", "claim_release", ["milestone-replacement"], { signer: "recipient", address: gateReadAddress });
    const replacementEntitlement = await readRecord(gateReadAddress, "get_entitlement", ["grant-study", "tranche-2"]) as any;
    if (replacementEntitlement.consumed !== true || replacementEntitlement.current_instruction_id !== "milestone-replacement") throw new Error("Replacement did not consume the one bound tranche.");
  }
}

async function runFixtureFallback() {
  const fixtureCode = await fs.readFile(path.join(root, "contracts/release_gate_fixture_registry.py"), "utf8");
  const fixtureRegistry = await deployOnce("fixture-deploy-registry", fixtureCode, [ownerAddress], "deployFixtureRegistry");
  const fixtureGate = await deployOnce("fixture-deploy-release-gate", sourceCode, [fixtureRegistry], "deployReleaseGateFixture");
  liveManifest.fallback_fixture = {
    ...liveManifest.fallback_fixture,
    required: true,
    completed: false,
    label: "Fixture-only transition; not an authentic registry notice or live LLM assessment",
    registry_address: fixtureRegistry,
    registry_explorer: `https://explorer-studio.genlayer.com/address/${fixtureRegistry}`,
    release_gate_address: fixtureGate,
    release_gate_explorer: `https://explorer-studio.genlayer.com/address/${fixtureGate}`,
    reason: liveManifest.fallback_fixture?.reason ?? "Live evidence preflight or validator processing could not complete the authentic state transition.",
  };
  await saveManifest();
  const fixtureParent = "fixture-parent-20261129";
  const fixtureChild = "fixture-child-20261129";
  const fixtureIndependent = "fixture-independent-20261129";
  if (!liveManifest.operations.some((op) => op.operation === "fixture-queue-claimed" && op.status === "FINALIZED")) await runWrite("fixture-queue-claimed", "queue_release", ["fixture-claimed", "grant-fixture", "tranche-1", recipientAddress, fixtureParent, 1, "Fixture-only first tranche; completed before the notice-like transition."], { address: fixtureGate });
  if (!liveManifest.operations.some((op) => op.operation === "fixture-queue-held" && op.status === "FINALIZED")) await runWrite("fixture-queue-held", "queue_release", ["fixture-held", "grant-fixture", "tranche-2", recipientAddress, fixtureParent, 1, "Fixture-only second tranche; blocked at unchanged decision v1."], { address: fixtureGate });
  if (!liveManifest.operations.some((op) => op.operation === "fixture-queue-independent" && op.status === "FINALIZED")) await runWrite("fixture-queue-independent", "queue_release", ["fixture-independent", "grant-unrelated", "tranche-1", recipientAddress, fixtureIndependent, 1, "Fixture-only unrelated tranche remains eligible."], { address: fixtureGate });
  if (!liveManifest.operations.some((op) => op.operation === "fixture-claim-before" && op.status === "FINALIZED")) await runWrite("fixture-claim-before", "claim_release", ["fixture-claimed"], { signer: "recipient", address: fixtureGate });
  if (!liveManifest.operations.some((op) => op.operation === "fixture-block-notice-like" && op.status === "FINALIZED")) await runWrite("fixture-block-notice-like", "block_for_notice_fixture", [], { address: fixtureRegistry });
  const fixtureAlreadyReassessed = liveManifest.operations.some((op) => op.operation === "fixture-reassess-parent" && op.status === "FINALIZED");
  if (!fixtureAlreadyReassessed) {
    const blockedParent = await readRecord(fixtureRegistry, "get_decision", [fixtureParent]) as any;
    const blockedChild = await readRecord(fixtureRegistry, "get_decision", [fixtureChild]) as any;
    const blockedInstruction = await readRecord(fixtureGate, "get_instruction", ["fixture-held"]) as any;
    const blockedEntitlement = await readRecord(fixtureGate, "get_entitlement", ["grant-fixture", "tranche-2"]) as any;
    if (blockedParent.version !== 1 || blockedParent.status !== "BLOCKED_REASSESSMENT" || blockedParent.authorization_enabled !== false) throw new Error("Fixture did not block its parent at unchanged v1.");
    if (blockedChild.status !== "BLOCKED_REASSESSMENT") throw new Error("Fixture did not preserve the blocked child state.");
    if (blockedInstruction.status !== "QUEUED" || blockedEntitlement.consumed !== false) throw new Error("Fixture block or rejected claim changed the held tranche before reassessment.");
    liveManifest.fallback_fixture.after_notice = { parent: blockedParent, child: blockedChild, held_instruction: blockedInstruction, tranche: blockedEntitlement };
    await saveManifest();
    if (!liveManifest.operations.some((op) => op.operation === "fixture-reject-blocked-claim" && op.status === "FINALIZED")) await runWrite("fixture-reject-blocked-claim", "claim_release", ["fixture-held"], { signer: "recipient", address: fixtureGate, expectReject: true });
    const heldAfterReject = await readRecord(fixtureGate, "get_instruction", ["fixture-held"]) as any;
    const trancheAfterReject = await readRecord(fixtureGate, "get_entitlement", ["grant-fixture", "tranche-2"]) as any;
    if (heldAfterReject.status !== "QUEUED" || trancheAfterReject.consumed !== false) throw new Error("Rejected blocked claim changed the held tranche.");
    liveManifest.fallback_fixture.after_notice.after_rejected_claim = { held_instruction: heldAfterReject, tranche: trancheAfterReject };
    await saveManifest();
    if (!liveManifest.operations.some((op) => op.operation === "fixture-claim-unrelated" && op.status === "FINALIZED")) await runWrite("fixture-claim-unrelated", "claim_release", ["fixture-independent"], { signer: "recipient", address: fixtureGate });
    if (!liveManifest.operations.some((op) => op.operation === "fixture-reassess-parent" && op.status === "FINALIZED")) await runWrite("fixture-reassess-parent", "reassess_parent_fixture", [], { address: fixtureRegistry });
  }
  const reassessedParent = await readRecord(fixtureRegistry, "get_decision", [fixtureParent]) as any;
  const reassessedChild = await readRecord(fixtureRegistry, "get_decision", [fixtureChild]) as any;
  if (reassessedParent.version !== 2 || reassessedParent.status !== "ACTIVE" || reassessedParent.last_validity !== "SUPPORTED") throw new Error("Fixture parent recovery did not reach SUPPORTED v2.");
  if (reassessedChild.status !== "BLOCKED_REASSESSMENT") throw new Error("Fixture parent recovery unexpectedly reactivated the child.");
  if (!liveManifest.operations.some((op) => op.operation === "fixture-reject-stale-claim" && op.status === "FINALIZED")) await runWrite("fixture-reject-stale-claim", "claim_release", ["fixture-held"], { signer: "recipient", address: fixtureGate, expectReject: true });
  if (!liveManifest.operations.some((op) => op.operation === "fixture-queue-replacement" && op.status === "FINALIZED")) await runWrite("fixture-queue-replacement", "queue_release", ["fixture-replacement", "grant-fixture", "tranche-2", recipientAddress, fixtureParent, 2, "Fixture-only replacement at supported parent decision v2."], { address: fixtureGate });
  if (!liveManifest.operations.some((op) => op.operation === "fixture-claim-replacement" && op.status === "FINALIZED")) await runWrite("fixture-claim-replacement", "claim_release", ["fixture-replacement"], { signer: "recipient", address: fixtureGate });
  liveManifest.fallback_fixture = {
    ...liveManifest.fallback_fixture,
    completed: true,
    final: {
      parent: reassessedParent,
      child: reassessedChild,
      independent: await readRecord(fixtureRegistry, "get_decision", [fixtureIndependent]),
      claimed: await readRecord(fixtureGate, "get_instruction", ["fixture-claimed"]),
      held: await readRecord(fixtureGate, "get_instruction", ["fixture-held"]),
      replacement: await readRecord(fixtureGate, "get_instruction", ["fixture-replacement"]),
      tranche: await readRecord(fixtureGate, "get_entitlement", ["grant-fixture", "tranche-2"]),
    },
  };
  await saveManifest();
}

if (liveManifest.fallback_fixture?.required && !liveManifest.fallback_fixture?.completed) {
  await runFixtureFallback();
}

liveManifest.final_state = {
  verified_at: new Date().toISOString(),
  registry: {
    source: await readRecord(registry, "get_source", [sourceId]),
    parent: await readRecord(registry, "get_decision", [parentId]),
    child: await readRecord(registry, "get_decision", [childId]),
    unrelated: await readRecord(registry, "get_decision", [independentId]),
    retraction_source: await readRecord(registry, "get_source", [retractionSourceId]),
    retraction_parent: await readRecord(registry, "get_decision", [retractionParentId]),
    retraction_child: await readRecord(registry, "get_decision", [retractionChildId]),
  },
  release_gate: {
    registry_address: await readRecord(gateReadAddress, "get_registry_address", []),
    instructions: await Promise.all(featured.map(async (id) => {
      try { return await readRecord(gateReadAddress, "get_instruction", [id]); } catch { return null; }
    })),
  },
};
await saveManifest();
console.log(JSON.stringify({ event: "proof-finished", gate: gateAddress, registry, operations: liveManifest.operations.map(({ operation, hash, status, execution, stage }) => ({ operation, hash, status, execution, stage })), fallback: liveManifest.fallback_fixture ?? null }));
