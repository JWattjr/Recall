"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import releaseDesk from "@/data/release-desk.json";
import { CHAIN_ID, CONTRACT, RELEASE_GATE, RELEASE_GATE_REGISTRY } from "@/lib/case";
import { connectWallet, readClient, submitContractWrite, type Provider } from "@/lib/network";
import { TransactionHashVariant } from "genlayer-js/types";

type Decision = {
  decision_id: string;
  version: number;
  status: string;
  authorization_enabled: boolean;
  owner: string;
  last_validity: string;
};
type Instruction = {
  instruction_id: string;
  grant_id: string;
  tranche_id: string;
  tranche_key: string;
  owner: string;
  recipient: string;
  decision_id: string;
  decision_version: number;
  payload: string;
  status: string;
  validity_at_queue: string;
};
type Preview = {
  available: boolean;
  eligible: boolean;
  reason: string;
  decision?: Decision;
};
type Item = { instruction?: Instruction; preview?: Preview; error?: string };
type LocalTx = { hash: string; method: string; stage: string; createdAt: string; execution?: string; status?: string };
const EXPLORER = "https://explorer-studio.genlayer.com";
const TX_KEY = "recall-release-gate-v1-transactions";
const configured = /^0x[0-9a-f]{40}$/i.test(RELEASE_GATE);
const featuredIds = releaseDesk.featuredInstructionIds as string[];
const fallbackFixture = releaseDesk.fallbackFixture;
const authenticRetraction = releaseDesk.authenticRetraction;
const fixtureRequired = fallbackFixture.required;
const txHash = (value: unknown): value is string => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);
const validityLabel = (value?: string) => value === "SUPPORTED"
  ? "Owner reassessment: SUPPORTED"
  : value === "REGISTERED_BY_AUTHORIZED_CALLER"
    ? "Initially ACTIVE by owner registration; not reassessed"
    : value || "Basis unavailable";

export function ReleaseDesk() {
  const [wallet, setWallet] = useState<string>();
  const [items, setItems] = useState<Record<string, Item>>({});
  const [checkedAt, setCheckedAt] = useState("");
  const [registryAddress, setRegistryAddress] = useState("");
  const [readError, setReadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [instructionId, setInstructionId] = useState("");
  const [grantId, setGrantId] = useState("");
  const [trancheId, setTrancheId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [decisionId, setDecisionId] = useState("");
  const [version, setVersion] = useState("1");
  const [payload, setPayload] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [transactions, setTransactions] = useState<LocalTx[]>([]);

  const refresh = useCallback(async () => {
    setBusy(true);
    setReadError("");
    const next: Record<string, Item> = {};
    try {
      if (!configured) throw new Error("ReleaseGate is not configured in this deployment.");
      const client = readClient();
      const pinned = await client.readContract({
        address: RELEASE_GATE,
        functionName: "get_registry_address",
        args: [],
        jsonSafeReturn: true,
        transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
      });
      if (String(pinned).toLowerCase() !== RELEASE_GATE_REGISTRY.toLowerCase())
        throw new Error("ReleaseGate registry binding does not match the accepted Recall contract.");
      setRegistryAddress(String(pinned));
      for (const id of featuredIds) {
        try {
          const instruction = await client.readContract({
            address: RELEASE_GATE,
            functionName: "get_instruction",
            args: [id],
            jsonSafeReturn: true,
            transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
          }) as unknown as Instruction;
          const preview = await client.readContract({
            address: RELEASE_GATE,
            functionName: "preview_release",
            args: [id],
            jsonSafeReturn: true,
            transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
          }) as unknown as Preview;
          next[id] = { instruction, preview };
        } catch {
          next[id] = { error: "Current instruction read unavailable. Claim eligibility is unknown and remains disabled." };
        }
      }
      setItems(next);
      setCheckedAt(new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos" }));
    } catch (error) {
      setReadError(error instanceof Error ? error.message : "Current ReleaseGate read unavailable.");
      setItems(next);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(TX_KEY) ?? "[]") as LocalTx[];
      setTransactions(saved.filter((tx) => txHash(tx.hash)).slice(-12));
    } catch { setTransactions([]); }
    if (featuredIds.length) void refresh();
  }, [refresh]);

  async function connect() {
    setBusy(true);
    setMessage("");
    try { setWallet(await connectWallet()); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Wallet connection failed."); }
    finally { setBusy(false); }
  }

  async function write(method: string, args: (string | number)[]) {
    if (!wallet) { setMessage("Connect the decision owner or bound recipient wallet first."); return; }
    if (!configured) { setMessage("This deployment has no configured ReleaseGate address."); return; }
    setBusy(true);
    setMessage("Estimating StudioNet fees and requesting the signed transaction…");
    try {
      const hash = await submitContractWrite(wallet as `0x${string}`, RELEASE_GATE, method, args, window.ethereum as Provider);
      const tx: LocalTx = { hash, method, stage: "submitted", createdAt: new Date().toISOString() };
      const pending = JSON.parse(localStorage.getItem(TX_KEY) ?? "[]") as LocalTx[];
      const saved = pending.some((item) => item.hash === hash)
        ? pending
        : [...pending, tx].slice(-12);
      localStorage.setItem(TX_KEY, JSON.stringify(saved));
      setTransactions(saved);
      setMessage("Transaction ID saved. Check this existing transaction; do not submit the same action again.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The transaction could not be submitted.");
    } finally { setBusy(false); }
  }

  async function checkTransaction(index: number) {
    const tx = transactions[index];
    if (!txHash(tx?.hash)) return;
    setBusy(true);
    try {
      const client = readClient();
      const receipt = await client.getTransaction({
        hash: tx.hash as Parameters<typeof client.getTransaction>[0]["hash"],
      });
      const leader = receipt.consensus_data?.leader_receipt?.[0];
      const updated = [...transactions];
      updated[index] = {
        ...tx,
        status: receipt.statusName ?? String(receipt.status ?? "UNKNOWN"),
        execution: String(leader?.execution_result ?? receipt.txExecutionResultName ?? "UNKNOWN"),
      };
      localStorage.setItem(TX_KEY, JSON.stringify(updated));
      setTransactions(updated);
      if (updated[index].status === "FINALIZED") await refresh();
    } catch {
      setMessage("Receipt unavailable. The saved transaction ID is preserved; retry checking this same ID later.");
    } finally { setBusy(false); }
  }

  const selected = selectedId ? items[selectedId] : undefined;
  const selectedInstruction = selected?.instruction;
  const selectedPreview = selected?.preview;
  const canClaim = !!wallet && !!selectedInstruction && selectedInstruction.recipient.toLowerCase() === wallet.toLowerCase() && selectedInstruction.status === "QUEUED" && selectedPreview?.available && selectedPreview.eligible;
  const canCancel = !!wallet && !!selectedInstruction && selectedInstruction.owner.toLowerCase() === wallet.toLowerCase() && selectedInstruction.status === "QUEUED";

  return <main className="release-desk">
    <header className="release-header">
      <a className="release-back" href="/"><ArrowLeft size={15} /> Recall evidence workspace</a>
      <div className="release-title-row">
        <div>
          <p className="release-eyebrow">RECALL · MILESTONE V1</p>
          <h1>Release Desk</h1>
          <p className="release-lede">A small, inspectable gate for synthetic grant tranches. Recall decides eligibility; ReleaseGate records the instruction and does not transfer funds.</p>
        </div>
        <button className="wallet-button" onClick={connect} disabled={busy}>{wallet ? wallet.slice(0, 6) + "…" + wallet.slice(-4) : "Connect wallet"}</button>
      </div>
      <div className="release-network"><span className="network-dot" /> GenLayer StudioNet · {CHAIN_ID} · Live reads use the GenLayer SDK</div>
    </header>

    <section className="release-intro" aria-labelledby="release-case-heading">
      <div>
        <span className="release-kicker">FEATURED CASE</span>
        <h2 id="release-case-heading">{fixtureRequired ? "A correction blocks only the dependent tranches." : "A correction pauses only the tranches that rely on it."}</h2>
        <p>{fixtureRequired
          ? "The authentic correction blocked the parent and child on StudioNet. Two live owner reviews returned UNCERTAIN, so the synthetic grant remains blocked. The separate fixture below shows how a replacement can be claimed."
          : "Completed releases remain in the audit trail. An unrelated grant remains eligible. A supported parent reassessment can authorize a replacement at its new version; the child decision remains blocked."}</p>
      </div>
      <a href={`${EXPLORER}/address/${configured ? RELEASE_GATE : RELEASE_GATE_REGISTRY}`} target="_blank" rel="noreferrer">Open contract in Explorer <ExternalLink size={14} /></a>
    </section>

    <section className="release-authentic" aria-labelledby="authentic-retraction-heading">
      <div>
        <span className="release-kicker">AUTHENTIC RETRACTION · STUDIO NET</span>
        <h2 id="authentic-retraction-heading">Publisher retraction blocks the dependent releases</h2>
        <p>Europe PMC’s indexed retraction for DOI <code>{authenticRetraction.doi}</code> (PMID {authenticRetraction.noticePmid}) finalized against its registered original (PMID {authenticRetraction.originalPmid}). The source is RETRACTED v2; its parent and child are blocked, the post-notice claim failed, and the completed pre-notice claim remains recorded.</p>
        <div className="release-fixture-links">
          <a href={`${EXPLORER}/tx/${authenticRetraction.noticeTransaction}`} target="_blank" rel="noreferrer">Retraction notice transaction <ExternalLink size={13} /></a>
          <a href={`${EXPLORER}/tx/${authenticRetraction.completedClaimTransaction}`} target="_blank" rel="noreferrer">Preserved completed claim <ExternalLink size={13} /></a>
          <a href={`${EXPLORER}/tx/${authenticRetraction.blockedClaimTransaction}`} target="_blank" rel="noreferrer">Rejected post-notice claim <ExternalLink size={13} /></a>
          <a href="https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29940049%20AND%20SRC:MED&resultType=core&format=json" target="_blank" rel="noreferrer">Europe PMC notice record <ExternalLink size={13} /></a>
        </div>
      </div>
    </section>

    <section className="release-timeline" aria-label="Recorded before and after timeline">
      <article><span>01 · BEFORE</span><strong>Parent and child ACTIVE v1</strong><p>The correction case queued two dependent instructions and an unrelated control. One dependent tranche was already claimed.</p></article>
      <article><span>02 · NOTICE FINALIZED</span><strong>Authorization disabled at v1</strong><p>Recall blocks the dependent instructions without changing the decision version. The completed and unrelated records stay intact.</p></article>
      {fixtureRequired
        ? <article><span>03 · LIVE OWNER REVIEWS</span><strong>Parent remains blocked · child remains blocked</strong><p>Both finalized reviews returned UNCERTAIN against the grant purpose. No new live dependent release was authorized.</p></article>
        : <article><span>03 · OWNER REVIEW</span><strong>Parent ACTIVE v2 · child still blocked</strong><p>The old version remains unusable. The owner issues a replacement tied to v2; a successful claim consumes the tranche once.</p></article>}
    </section>

    {fixtureRequired && <section className="release-fixture" aria-labelledby="fixture-proof-heading">
      <div>
        <span className="release-kicker">SEPARATE FIXTURE DEPLOYMENT</span>
        <h2 id="fixture-proof-heading">Successful recovery mechanics, labeled honestly</h2>
        <p>The live correction and the two UNCERTAIN owner reviews above are authentic StudioNet registry executions. The complete SUPPORTED recovery, stale-version rejection and replacement claim use a deterministic fixture registry and fixture ReleaseGate; they are not an authentic publisher notice or live LLM result.</p>
        <p className="release-fixture-detail">Fixture parent: <code>{fallbackFixture.parentId}</code> · child: <code>{fallbackFixture.childId}</code> · unrelated branch: <code>{fallbackFixture.independentId}</code></p>
        <div className="release-fixture-links">
          <a href={`${EXPLORER}/address/${fallbackFixture.registryAddress}`} target="_blank" rel="noreferrer">Fixture registry <ExternalLink size={13} /></a>
          <a href={`${EXPLORER}/address/${fallbackFixture.releaseGateAddress}`} target="_blank" rel="noreferrer">Fixture ReleaseGate <ExternalLink size={13} /></a>
          {fallbackFixture.failedLiveReassessmentTransactions.map((hash) => <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer" key={hash}>Live reassessment · {hash.slice(0, 10)}… <ExternalLink size={13} /></a>)}
        </div>
      </div>
    </section>}

    <section className="release-live" aria-labelledby="live-read-heading">
      <div className="release-section-title">
        <div><span className="release-kicker">FINALIZED CONTRACT READS</span><h2 id="live-read-heading">Instruction eligibility</h2><p>Each preview is advisory. The claim method performs its own synchronous Recall view read during execution.</p></div>
        <button className="release-refresh" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} /> {busy ? "Reading…" : "Refresh live reads"}</button>
      </div>
      <p className="release-read-stamp" role="status">{checkedAt ? `Last read ${checkedAt}` : featuredIds.length ? "Current read not yet available" : "This deployment is awaiting its fresh ReleaseGate proof."}</p>
      {readError && <p className="release-alert" role="alert"><ShieldAlert size={16} /> {readError}</p>}
      {registryAddress && <p className="release-binding">Pinned Recall registry: <code>{registryAddress}</code> · <a href={`${EXPLORER}/address/${registryAddress}`} target="_blank" rel="noreferrer">Explorer <ExternalLink size={12} /></a></p>}
      {featuredIds.length === 0 && <div className="release-empty">No live release instructions are published in this build yet.</div>}
      <div className="release-cards">
        {featuredIds.map((id) => {
          const item = items[id];
          const instruction = item?.instruction;
          const preview = item?.preview;
          const decision = preview?.decision;
          return <article className="release-card" key={id}>
            <div className="release-card-top"><div><span className="release-kicker">INSTRUCTION</span><h3>{instruction?.grant_id ?? id} <small>· {instruction?.tranche_id ?? "reading…"}</small></h3></div><span className={`release-state ${preview?.eligible ? "eligible" : "blocked"}`}>{instruction?.status ?? (item?.error ? "UNAVAILABLE" : "READING")}</span></div>
            {item?.error && <p className="release-alert"><ShieldAlert size={15} /> {item.error}</p>}
            {instruction && <>
              <p className="release-payload">{instruction.payload}</p>
              <dl className="release-detail-grid"><div><dt>Decision</dt><dd>{instruction.decision_id}</dd></div><div><dt>Bound version</dt><dd>v{instruction.decision_version}</dd></div><div><dt>Current decision</dt><dd>{decision ? `${decision.status} v${decision.version}` : "Unavailable"}</dd></div><div><dt>Eligibility basis</dt><dd>{validityLabel(decision?.last_validity ?? instruction.validity_at_queue)}</dd></div><div><dt>Recipient</dt><dd><code>{instruction.recipient}</code></dd></div><div><dt>Current read</dt><dd>{preview?.available ? preview.reason : "Unavailable; denied"}</dd></div></dl>
              <p className="release-claim-note"><ShieldCheck size={15} /> {preview?.eligible ? "Current view permits the recipient to try claiming. The contract checks again when the signed write executes." : preview?.reason ?? "Eligibility unavailable. Claim is disabled."}</p>
              <button className="release-select" onClick={() => setSelectedId(id)} aria-pressed={selectedId === id}>{selectedId === id ? "Selected for action" : "Select instruction"}</button>
            </>}
          </article>;
        })}
      </div>
    </section>

    <section className="release-controls" aria-labelledby="release-controls-heading">
      <div><span className="release-kicker">WALLET ACTIONS</span><h2 id="release-controls-heading">Queue, claim, cancel or replace</h2><p>Only the recorded decision owner can queue/cancel. Only the bound recipient can claim. A cancelled or stale instruction remains visible in its audit history.</p></div>
      <div className="release-forms">
        <form className="release-form" onSubmit={(event) => { event.preventDefault(); void write("queue_release", [instructionId, grantId, trancheId, recipient, decisionId, Number(version), payload]); }}>
          <h3>Queue a tranche instruction</h3>
          <label>New instruction ID<input required minLength={1} maxLength={48} pattern="[A-Za-z0-9][A-Za-z0-9_-]*" value={instructionId} onChange={(e) => setInstructionId(e.target.value)} /></label>
          <div className="release-two-col"><label>Grant ID<input required maxLength={48} value={grantId} onChange={(e) => setGrantId(e.target.value)} /></label><label>Tranche ID<input required maxLength={48} value={trancheId} onChange={(e) => setTrancheId(e.target.value)} /></label></div>
          <label>Bound recipient address<input required pattern="0x[0-9a-fA-F]{40}" value={recipient} onChange={(e) => setRecipient(e.target.value)} /></label>
          <div className="release-two-col"><label>Recall decision ID<input required maxLength={48} value={decisionId} onChange={(e) => setDecisionId(e.target.value)} /></label><label>Expected version<input required type="number" min={1} step={1} value={version} onChange={(e) => setVersion(e.target.value)} /></label></div>
          <label>Non-monetary release instruction<textarea required maxLength={1000} rows={3} value={payload} onChange={(e) => setPayload(e.target.value)} /></label>
          <button type="submit" disabled={busy || !wallet || !configured}>Queue instruction</button>
          <small>Queue is tied to the exact owner, recipient, decision, version, grant/tranche key and payload.</small>
        </form>
        <div className="release-form release-action-form">
          <h3>Act on selected instruction</h3>
          <p>{selectedInstruction ? `${selectedInstruction.grant_id} / ${selectedInstruction.tranche_id} · ${selectedInstruction.instruction_id}` : "Select a live-read instruction above."}</p>
          <button type="button" disabled={busy || !canClaim} onClick={() => selectedInstruction && void write("claim_release", [selectedInstruction.instruction_id])}>Claim as bound recipient</button>
          <button type="button" className="secondary" disabled={busy || !canCancel} onClick={() => selectedInstruction && void write("cancel_release", [selectedInstruction.instruction_id])}>Cancel as owner</button>
          <p className="release-small-note">To replace a cancelled or stale instruction, queue a new instruction ID with the same grant and tranche. After owner reassessment, bind the replacement to the new decision version. Replay of a claimed tranche is rejected.</p>
        </div>
      </div>
      {message && <p className="release-message" role="status">{message}</p>}
      {transactions.length > 0 && <div className="release-transactions"><h3>Saved transaction IDs</h3>{transactions.map((tx, i) => <div className="release-tx-row" key={`${tx.hash}-${i}`}><span>{tx.method} · {tx.status ?? "SAVED"} · {tx.execution ?? "not checked"}</span><a href={`${EXPLORER}/tx/${tx.hash}`} target="_blank" rel="noreferrer">{tx.hash.slice(0, 12)}… <ExternalLink size={12} /></a><button onClick={() => void checkTransaction(i)} disabled={busy}>Check this ID</button></div>)}</div>}
    </section>

    <footer className="release-footer"><p>StudioNet is a hosted simulator. Grant and recipient records are synthetic. ReleaseGate stores instructions only: it does not hold funds, transfer tokens or contact an external grant system.</p><p>Review the consumer proof and source: <a href={releaseDesk.proofManifest} target="_blank" rel="noreferrer">ReleaseGate v1 proof <ExternalLink size={12} /></a> · <a href="https://github.com/JWattjr/Recall/blob/main/contracts/release_gate.py" target="_blank" rel="noreferrer">Contract source <ExternalLink size={12} /></a> · <a href={`${EXPLORER}/address/${configured ? RELEASE_GATE : RELEASE_GATE_REGISTRY}`} target="_blank" rel="noreferrer">Explorer <ExternalLink size={12} /></a> · <a href="/">Recall <ExternalLink size={12} /></a></p></footer>
  </main>;
}
