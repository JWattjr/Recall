import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionHashVariant } from "genlayer-js/types";
import { CONTRACT, RELEASE_GATE } from "./case";
import { transactionPhase, type Tx } from "./model";
let browserPacerInstalled = false;
let rpcQueue = Promise.resolve();
let lastBrowserRpcAt = 0;
let lastBrowserReceiptPollAt = 0;
function installBrowserRpcPacer() {
  if (typeof window === "undefined" || browserPacerInstalled) return;
  browserPacerInstalled = true;
  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://studio.genlayer.com/api"))
      return originalFetch(input, init);
    let method = "";
    try {
      method = JSON.parse(String(init?.body ?? "{}")).method ?? "";
    } catch { /* Non-JSON request; only the general limiter applies. */ }
    const receiptPoll = ["eth_getTransactionReceipt", "eth_getTransactionByHash", "gen_getTransactionLifecycle"].includes(method);
    const turn = rpcQueue.then(async () => {
      const now = Date.now();
      const wait = Math.max(
        0,
        2200 - (now - lastBrowserRpcAt),
        receiptPoll ? 10000 - (now - lastBrowserReceiptPollAt) : 0,
      );
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      lastBrowserRpcAt = Date.now();
      if (receiptPoll) lastBrowserReceiptPollAt = lastBrowserRpcAt;
    });
    rpcQueue = turn.catch(() => undefined);
    await turn;
    return originalFetch(input, init);
  };
}
export const readClient = () => {
  installBrowserRpcPacer();
  return createClient({ chain: studionet });
};
export async function readRecord(kind: "source" | "decision", id: string) {
  return readClient().readContract({
    address: CONTRACT,
    functionName: "get_" + kind,
    args: [id],
    jsonSafeReturn: true,
    transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
  });
}
export async function readTransaction(hash: `0x${string}`) {
  const client = readClient();
  const receipt = await client.getTransaction({
    hash: hash as Parameters<typeof client.getTransaction>[0]["hash"],
  });
  const status = receipt.statusName ?? String(receipt.status ?? "UNKNOWN");
  const leader = receipt.consensus_data?.leader_receipt?.[0];
  const execution =
    receipt.txExecutionResultName ?? leader?.execution_result ?? "UNKNOWN";
  const result = leader?.result as unknown as { status?: string } | undefined;
  const normalized =
    result?.status === "rollback"
      ? "ROLLBACK"
      : execution === "FINISHED_WITH_RETURN"
        ? "SUCCESS"
        : execution;
  const readable = (leader?.result as unknown as { payload?: { readable?: string } })?.payload?.readable;
  const noticeId = result?.status === "return" ? readable?.match(/"notice_id":"([^"]+)"/)?.[1] : undefined;
  return {
    ...(noticeId ? { expectedNoticeId: noticeId } : {}),
    status,
    execution,
    phase: transactionPhase(status, normalized, receipt.resultName ?? receipt.result),
    receipt: {
      hash: receipt.hash,
      status,
      execution,
      consensus: receipt.resultName ?? receipt.result,
      leader: leader
        ? {
            vote: leader.vote,
            execution_result: leader.execution_result,
            result: leader.result,
          }
        : undefined,
    },
  };
}
export async function fetchLive(
  sourceIds: string[],
  decisionIds: string[],
  fresh = false,
) {
  const query = new URLSearchParams({
    sources: sourceIds.join(","),
    decisions: decisionIds.join(","),
    fresh: fresh ? "1" : "0",
  });
  const r = await fetch("/api/case?" + query, { cache: "no-store" });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error);
  return result;
}
export async function pollTransaction(tx: Tx): Promise<Tx> {
  const r = await fetch("/api/transaction/" + tx.hash, { cache: "no-store" });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error);
  return { ...tx, ...result };
}
export async function fetchRecords(
  sourceIds: string[], decisionIds: string[], notices = false, history = false,
) {
  const query = new URLSearchParams({
    scope: "records", fresh: "1", sources: sourceIds.join(","),
    decisions: decisionIds.join(","), notices: notices ? "1" : "0", history: history ? "1" : "0",
  });
  const response = await fetch("/api/case?" + query, { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
export type Provider = {
  request: (args: {
    method: string;
    params?: unknown[] | object;
  }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    listener: (...args: unknown[]) => void,
  ) => void;
};
export type ReleaseGateWriteMethod =
  | "queue_release"
  | "claim_release"
  | "cancel_release";
const PENDING_TX_KEY = "recall-release-gate-v1-transactions";
function providerThatPersistsHash(
  provider: Provider,
  method: string,
): Provider {
  return {
    ...provider,
    request: async (request) => {
      const result = await provider.request(request);
      if (
        request.method === "eth_sendTransaction" &&
        typeof result === "string" &&
        /^0x[0-9a-f]{64}$/i.test(result) &&
        typeof window !== "undefined"
      ) {
        try {
          const existing = JSON.parse(
            window.localStorage.getItem(PENDING_TX_KEY) ?? "[]",
          ) as Array<Record<string, unknown>>;
          if (!existing.some((tx) => tx.hash === result)) {
            existing.push({
              hash: result,
              method,
              stage: "submitted",
              createdAt: new Date().toISOString(),
            });
            window.localStorage.setItem(
              PENDING_TX_KEY,
              JSON.stringify(existing.slice(-12)),
            );
          }
        } catch {
          console.warn("Submitted transaction hash could not be saved in browser storage.", result);
        }
      }
      return result;
    },
  };
}
const LLM_FEE_OPTIONS = {
  leaderTimeunitsAllocation: 300n,
  validatorTimeunitsAllocation: 600n,
  executionBudgetPerRound: 788520000000000n,
} as const;
export const feeOptionsForWrite = (method: string) =>
  ["submit_notice", "reassess_decision", "contest_notice"].includes(method)
    ? LLM_FEE_OPTIONS
    : {};
export async function writeWithEstimatedFees(
  client: ReturnType<typeof createClient>,
  method: string,
  write: {
    address: `0x${string}`;
    functionName: string;
    args: (string | bigint)[];
    value?: bigint;
  },
) {
  const estimate = await client.estimateTransactionFees(feeOptionsForWrite(method));
  const feeValue = BigInt(estimate.feeValue);
  if (feeValue <= 0n) throw new Error("StudioNet returned an invalid zero fee estimate.");
  return client.writeContract({
    ...write,
    fees: { distribution: estimate.distribution, feeValue: feeValue * 10n },
  });
}
declare global {
  interface Window {
    ethereum?: Provider;
  }
}
export async function connectWallet() {
  if (!window.ethereum)
    throw new Error(
      "Install an EIP-1193 wallet such as MetaMask, then connect on StudioNet.",
    );
  const accounts = (await window.ethereum.request({
    method: "eth_requestAccounts",
  })) as string[];
  if (!accounts[0]) throw new Error("No wallet account was selected.");
  await ensureNetwork();
  return accounts[0] as `0x${string}`;
}
export async function ensureNetwork() {
  const provider = window.ethereum;
  if (!provider) throw new Error("Wallet unavailable.");
  const chain = await provider.request({ method: "eth_chainId" });
  if (String(chain).toLowerCase() !== "0x" + studionet.id.toString(16)) {
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + studionet.id.toString(16) }],
      });
    } catch (e) {
      if ((e as { code?: number }).code !== 4902) throw e;
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: "0x" + studionet.id.toString(16),
            chainName: studionet.name,
            nativeCurrency: studionet.nativeCurrency,
            rpcUrls: [studionet.rpcUrls.default.http[0]],
          },
        ],
      });
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + studionet.id.toString(16) }],
      });
    }
  }
  const actual = await provider.request({ method: "eth_chainId" });
  if (String(actual).toLowerCase() !== "0x" + studionet.id.toString(16))
    throw new Error(
      "Switch the wallet to StudioNet, chain 61999, before signing.",
    );
}
export async function submitWrite(
  account: `0x${string}`,
  method: Tx["method"],
  args: (string | number)[],
) {
  return submitContractWrite(account, CONTRACT, method, args, window.ethereum);
}
export async function submitReleaseGateWrite(
  account: `0x${string}`,
  method: ReleaseGateWriteMethod,
  args: (string | number)[],
  provider: Provider | undefined = window.ethereum,
) {
  return submitContractWrite(account, RELEASE_GATE, method, args, provider);
}
export async function submitContractWrite(
  account: `0x${string}`,
  address: `0x${string}`,
  method: string,
  args: (string | number)[],
  provider: Provider | undefined = window.ethereum,
) {
  installBrowserRpcPacer();
  await ensureNetwork();
  if (!provider) throw new Error("Wallet unavailable.");
  const current = (await provider.request({
    method: "eth_accounts",
  })) as string[];
  if (current[0]?.toLowerCase() !== account.toLowerCase())
    throw new Error("Wallet account changed. Reconnect before signing.");
  const client = createClient({
    chain: studionet,
    account,
    provider: providerThatPersistsHash(provider, method) as NonNullable<
      Parameters<typeof createClient>[0]
    >["provider"],
  });
  const hash: unknown = await writeWithEstimatedFees(client, method, {
    address,
    functionName: method,
    args: args.map((v) => (typeof v === "number" ? BigInt(v) : v)),
    value: 0n,
  });
  if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash))
    throw new Error(
      "The wallet returned no valid GenLayer transaction ID. Inspect the wallet before retrying.",
    );
  return hash;
}

// Deployment helper for the isolated milestone proof runner. It uses the same
// provider and 10x fee policy as ordinary app writes.
export async function deployReleaseGate(
  account: `0x${string}`,
  code: string,
  registry: `0x${string}`,
  provider: Provider | undefined = window.ethereum,
) {
  return deployContractWithEstimatedFees(account, code, [registry], provider, "deployReleaseGate");
}

export async function deployContractWithEstimatedFees(
  account: `0x${string}`,
  code: string,
  args: Array<string | bigint>,
  provider: Provider | undefined = window.ethereum,
  method = "deployContract",
) {
  installBrowserRpcPacer();
  await ensureNetwork();
  if (!provider) throw new Error("Wallet unavailable.");
  const current = (await provider.request({ method: "eth_accounts" })) as string[];
  if (current[0]?.toLowerCase() !== account.toLowerCase())
    throw new Error("Wallet account changed. Reconnect before signing.");
  const client = createClient({
    chain: studionet,
    account,
    provider: providerThatPersistsHash(provider, method) as NonNullable<Parameters<typeof createClient>[0]>["provider"],
  });
  const estimate = await client.estimateTransactionFees({});
  const feeValue = BigInt(estimate.feeValue);
  if (feeValue <= 0n) throw new Error("StudioNet returned an invalid zero fee estimate.");
  const hash: unknown = await client.deployContract({
    code,
    args,
    fees: { distribution: estimate.distribution, feeValue: feeValue * 10n },
  });
  if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash))
    throw new Error("The wallet returned no valid GenLayer deployment transaction ID.");
  return hash;
}
