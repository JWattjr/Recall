import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const portal = JSON.parse(await fs.readFile(path.join(root, "docs", "submission", "portal-fields.json"), "utf8"));
const responseText = (await fs.readFile(path.join(root, "docs", "submission", "STEWARD_RESPONSE.md"), "utf8"))
  .replace(/^# .*\r?\n+/, "").trim();
const urls = [...new Set([
  portal.website,
  portal.github,
  ...portal.contractLinks,
  ...portal.evidence.map((entry) => entry.url),
].filter(Boolean))];
const links = [];
for (const [index, url] of urls.entries()) {
  if (index) await new Promise((resolve) => setTimeout(resolve, 2200));
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; RecallSubmissionLinkCheck/1.0)" },
    });
    links.push({ url, status: response.status, final_url: response.url, ok: response.ok });
    await response.body?.cancel();
  } catch (error) {
    links.push({ url, status: null, final_url: null, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}
const contractTypeRows = portal.evidence.filter((entry) => entry.type === "GenLayer Explorer Contract");
const requiredReleaseGateRow = contractTypeRows.some((entry) => entry.url === portal.contractLinks[0]);
const hasAllContractRows = portal.contractLinks.every((url) => contractTypeRows.some((entry) => entry.url === url));
const fieldLengths = {
  title: portal.title.length,
  oneLiner: portal.oneLiner.length,
  description: portal.description.length,
  expectedOutcome: portal.expectedOutcome.length,
  stewardResponse: responseText.length,
};
const fieldsWithinLimits = fieldLengths.description <= 1000 && fieldLengths.expectedOutcome <= 500;
const report = {
  checked_at: new Date().toISOString(),
  link_count: links.length,
  all_links_ok: links.every((link) => link.ok),
  required_release_gate_explorer_contract_row: requiredReleaseGateRow,
  all_contracts_have_separate_evidence_rows: hasAllContractRows,
  fields_within_limits: fieldsWithinLimits,
  field_lengths: fieldLengths,
  links,
};
await fs.writeFile(path.join(root, "docs", "submission", "link-check.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  checked_at: report.checked_at,
  link_count: report.link_count,
  all_links_ok: report.all_links_ok,
  all_contracts_have_separate_evidence_rows: hasAllContractRows,
  fields_within_limits: fieldsWithinLimits,
  failures: links.filter((link) => !link.ok),
}, null, 2));
if (!requiredReleaseGateRow || !hasAllContractRows || !fieldsWithinLimits || !report.all_links_ok) process.exitCode = 1;
