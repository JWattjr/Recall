# Recall ReleaseGate Milestone V1 proof

Generated 2026-11-29T20:05:10.212Z. Network: GenLayer StudioNet, chain 61999 (hosted simulator).

## Contracts

- Accepted Recall registry: [0x790b3faD72076e1A5A3eA3C1FE84FfA09435aB05](https://explorer-studio.genlayer.com/address/0x790b3faD72076e1A5A3eA3C1FE84FfA09435aB05) · normalized source SHA-256 `fd2d74310d6b59fe58b0a05c8139b143c54436e7dbe98772636855d38590676c`.
- ReleaseGate: [0xe44F910eB995AF73A8CB01B21687bcCeE531c0F5](https://explorer-studio.genlayer.com/address/0xe44F910eB995AF73A8CB01B21687bcCeE531c0F5) · pinned registry 0x790b3faD72076e1A5A3eA3C1FE84FfA09435aB05.
- Fixture-only registry: [0xd766EBd2E18DACc582CfE28b39e448dC6A85624B](https://explorer-studio.genlayer.com/address/0xd766EBd2E18DACc582CfE28b39e448dC6A85624B).
- Fixture-only ReleaseGate: [0x45A9E0b3e22dc496804D16B9245b033427B222f9](https://explorer-studio.genlayer.com/address/0x45A9E0b3e22dc496804D16B9245b033427B222f9).
- [Sanitized proof snapshot](../deployments/release-gate-v1-proof.json) lists every persisted hash and expected final status without private keys or raw receipts. [Network verification](../deployments/release-gate-v1-network-verification.json) records fresh SDK receipt and finalized-state readbacks.

The accepted registry deployment and archived cases were left in place. ReleaseGate is a separate consumer contract. It stores non-monetary instructions only and never holds or transfers funds.

## Authentic correction

Europe PMC records [original PMID 28664264](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:28664264%20AND%20SRC:MED&resultType=core&format=json) and [correction PMID 29294252](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29294252%20AND%20SRC:MED&resultType=core&format=json) were registered under DOI `10.1007/s12687-017-0310-z`. The material-correction transaction finalized and advanced the source to CORRECTED v2. Parent and child were blocked; the parent was subsequently reassessed twice and remains blocked because both live outcomes were UNCERTAIN. No live dependent release was restored. The independent branch stayed available. The completed claim and unrelated claim remain recorded.

## Authentic retraction

Europe PMC indexed original [PMID 29641633](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29641633%20AND%20SRC:MED&resultType=core&format=json) and authentic retraction [PMID 29940049](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29940049%20AND%20SRC:MED&resultType=core&format=json) identify DOI `10.11607/prd.476`. The notice finalized as RETRACTION, advancing the source to RETRACTED v2 and blocking the dependent parent and child. The dependent claim after the notice was rejected; the claim finalized before the notice remains in history. The run records the notice at [Explorer](https://explorer-studio.genlayer.com/tx/0x784e44e1a65d561903a8020e384f37085da465ad53585b6fcee7bea2f6ba9999), the preserved claim at [Explorer](https://explorer-studio.genlayer.com/tx/0x43a4da0aad69b01c76a88b8a593b306695f2949dcaca29f8f980ebc5928767cc), and rejected held claim at [Explorer](https://explorer-studio.genlayer.com/tx/0x517be4eba7a982c3fe078dc2885879051fe134a12026dcb78675a57546554a87).

## Evidence checks

Immediately before each authentic notice write, the exact registered source and notice URLs were fetched three times off-chain. The canonical Europe PMC record (PMID, DOI, title, publication types, abstract and correction entries) had the same digest on all samples and passed identifier matching. Host and caller negative cases were also preflighted against exact URLs before the compliant rejection writes.

| Evidence | URL | Result |
| --- | --- | --- |
| original | [Europe PMC / source URL](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:28664264%20AND%20SRC:MED&resultType=core&format=json) | 10.1007/s12687-017-0310-z · HTTP 200 × 3 · sha256:5bad168f28efd1c209bd385b6f83280defda34821dc3c05a1767ec7b30365390 · identifier match: true |
| correction_notice | [Europe PMC / source URL](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29294252%20AND%20SRC:MED&resultType=core&format=json) | 10.1007/s12687-017-0310-z · HTTP 200 × 3 · sha256:fc29fbd64ce19aa171d89cf0b3055a01934f24110c844265f5336d806d0e32ec · identifier match: true |
| retraction_original | [Europe PMC / source URL](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29641633%20AND%20SRC:MED&resultType=core&format=json) | 10.11607/prd.476 · HTTP 200 × 3 · sha256:3538ac7494f89a497972fccd17287f74792d729c3d4f91b600315525364ee1ed · identifier match: true |
| retraction_notice | [Europe PMC / source URL](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29940049%20AND%20SRC:MED&resultType=core&format=json) | 10.11607/prd.476 · HTTP 200 × 3 · sha256:7d6e7f193e98498ca3950cd196163bf3609ef12ab67d72de1e427c9016a56708 · identifier match: true |
| host_rejection | [Europe PMC / source URL](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:29294252%20AND%20SRC:MED&resultType=core&format=json) | 10.1007/s12687-017-0310-z · HTTP 200 × 3 · sha256:fc29fbd64ce19aa171d89cf0b3055a01934f24110c844265f5336d806d0e32ec · identifier match: true |
| caller_rejection | [Europe PMC / source URL](https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=29294252&retmode=text&rettype=medline) | 10.1007/s12687-017-0310-z · HTTP 200 × 3 · sha256:3cabf21b061ab0b31d777945f9a1533eccc78ac2eb0617da75941d2b5ab0516a · identifier match: true |

## Fixture-only recovery

Fixture-only transition; not an authentic registry notice or live LLM assessment. Reason: Two live owner reassessments completed without SUPPORTED: the independent COPE source did not support the original grant purpose, and the correction notice did not by itself support restored use of the reported findings. The full successful recovery is therefore shown only on a separately labeled deterministic fixture deployment.

On the separately deployed deterministic fixture, an explicit supported parent reassessment moved the parent to ACTIVE v2. The child remained BLOCKED_REASSESSMENT v1. The old held instruction became SUPERSEDED; a replacement tied to v2 was claimed and its entitlement was consumed once. This does not claim an authentic notice or a successful live LLM reassessment.

## Direct and frontend checks

- ReleaseGate and fixture registry: GenVM lint and SDK validation pass.
- Direct tests: ReleaseGate signer, duplicate tranche across fresh IDs, unchanged-version block, stale version, registry failure, cancel and replace; evidence canonicalization/retry tests also pass.
- Frontend: TypeScript check and unit tests pass. The live runner invokes the app’s shared write function with a scripted EIP-1193 provider backed by faucet-funded test keys. It exercises GenLayer fee estimation and applies the x10 multiplier. The desktop production check separately verified the live reads. Interactive wallet signing in the desktop browser was not part of that check.
- `npm run verify:network` passed all 28 accepted-registry checks and 65 ReleaseGate checks, including finalized status and contract destination for all 40 recorded transactions. Run it from `frontend` after `npm ci` in a public clone. It reads the published snapshots and saves its reports under ignored `.data/`.

## Transaction record

“Executed” means finalized execution succeeded. “Rejected” means a finalized ERROR/rollback was expected and left state unchanged. The two live correction owner-reassessment transactions executed, but their semantic result was UNCERTAIN, which left the authorization blocked. Fixture transactions are called out separately.

| Stage | Transaction | Result |
| --- | --- | --- |
| register-source | [0x7ba312817eece75a6406ec623666cfd833b664954b4701779a1f7101f550b7e4](https://explorer-studio.genlayer.com/tx/0x7ba312817eece75a6406ec623666cfd833b664954b4701779a1f7101f550b7e4) | Executed · FINALIZED / SUCCESS |
| register-parent | [0x978cab687e75db4a2fbc2caeb4ebc9cb94efbb491f0eed39ace8179e991577d9](https://explorer-studio.genlayer.com/tx/0x978cab687e75db4a2fbc2caeb4ebc9cb94efbb491f0eed39ace8179e991577d9) | Executed · FINALIZED / SUCCESS |
| register-child | [0x3163f109bdcf1b1a05d199a4b4ecbd7acd4784f35217be92d0dc532398704a30](https://explorer-studio.genlayer.com/tx/0x3163f109bdcf1b1a05d199a4b4ecbd7acd4784f35217be92d0dc532398704a30) | Executed · FINALIZED / SUCCESS |
| register-independent | [0x2635660c4ab90c625e9af86d7bba9bc9afe22bd3767679a8977c639f1818c315](https://explorer-studio.genlayer.com/tx/0x2635660c4ab90c625e9af86d7bba9bc9afe22bd3767679a8977c639f1818c315) | Executed · FINALIZED / SUCCESS |
| reject-unauthorized-host | [0x64d8daaceeca7b50721893d04e1938a33fa70b4d3a892156e131dbb672b9b338](https://explorer-studio.genlayer.com/tx/0x64d8daaceeca7b50721893d04e1938a33fa70b4d3a892156e131dbb672b9b338) | Rejected · FINALIZED / ERROR |
| reject-unauthorized-caller | [0x139808231026fd1522a132cdfb0fa6a13d27aea2549ec7f4832c2a4bb4dff23e](https://explorer-studio.genlayer.com/tx/0x139808231026fd1522a132cdfb0fa6a13d27aea2549ec7f4832c2a4bb4dff23e) | Rejected · FINALIZED / ERROR |
| deploy-release-gate | [0x67e925ed20dc8cf7befc1083370fea817fa15aeeabc329d63bc5da13cb0ead6d](https://explorer-studio.genlayer.com/tx/0x67e925ed20dc8cf7befc1083370fea817fa15aeeabc329d63bc5da13cb0ead6d) | Executed · FINALIZED / SUCCESS |
| queue-parent-claimed | [0xf74a987dbcb0c73d52c4c91b6e62bea2c9b551ab6ba2ecfbe78046f993dad13d](https://explorer-studio.genlayer.com/tx/0xf74a987dbcb0c73d52c4c91b6e62bea2c9b551ab6ba2ecfbe78046f993dad13d) | Executed · FINALIZED / SUCCESS |
| queue-parent-held | [0xf3591213f26e40e4b055a89f27762c6a9a4eef6e3a736808b7f660c7e6ebe005](https://explorer-studio.genlayer.com/tx/0xf3591213f26e40e4b055a89f27762c6a9a4eef6e3a736808b7f660c7e6ebe005) | Executed · FINALIZED / SUCCESS |
| queue-independent | [0xb19d678fa809fec109ac5c0fe8c0d2a2c5ba5394e08b0985115976e184049e7a](https://explorer-studio.genlayer.com/tx/0xb19d678fa809fec109ac5c0fe8c0d2a2c5ba5394e08b0985115976e184049e7a) | Executed · FINALIZED / SUCCESS |
| claim-parent-before-notice | [0x2ff5a4806f3c6aaf2d3554585a466400e153ff9698fd0181b497dc79e8a8e444](https://explorer-studio.genlayer.com/tx/0x2ff5a4806f3c6aaf2d3554585a466400e153ff9698fd0181b497dc79e8a8e444) | Executed · FINALIZED / SUCCESS |
| correction-notice-attempt-1 | [0x605c3760dfd0c048a3f8c85f24743ad6f1af5e6c956be2a4cce62275a2e961e3](https://explorer-studio.genlayer.com/tx/0x605c3760dfd0c048a3f8c85f24743ad6f1af5e6c956be2a4cce62275a2e961e3) | Executed · FINALIZED / SUCCESS |
| reject-held-claim-after-notice | [0xaaecfaf5e1a012ce0e21164016dd3360c783726fb8c38bd93479973a6e39c11c](https://explorer-studio.genlayer.com/tx/0xaaecfaf5e1a012ce0e21164016dd3360c783726fb8c38bd93479973a6e39c11c) | Rejected · FINALIZED / ERROR |
| claim-independent-after-notice | [0xfa2b78c33620dfbce2a1472c32837ece4cc86eeba6212b5edb1506f8561c01a0](https://explorer-studio.genlayer.com/tx/0xfa2b78c33620dfbce2a1472c32837ece4cc86eeba6212b5edb1506f8561c01a0) | Executed · FINALIZED / SUCCESS |
| owner-reassessment-attempt-1 | [0xb06afbd10f699b51396a81dc114fc07bd9622ec4de1ba991ab6583cdb6054933](https://explorer-studio.genlayer.com/tx/0xb06afbd10f699b51396a81dc114fc07bd9622ec4de1ba991ab6583cdb6054933) | Executed · FINALIZED / SUCCESS; semantic result UNCERTAIN |
| owner-reassessment-attempt-2 | [0x7188d50d3ff3cd20974735a3daa008ef1885b69fca6aa073c6ab44c11e7b608f](https://explorer-studio.genlayer.com/tx/0x7188d50d3ff3cd20974735a3daa008ef1885b69fca6aa073c6ab44c11e7b608f) | Executed · FINALIZED / SUCCESS; semantic result UNCERTAIN |
| Fixture only · fixture-deploy-registry | [0xe2c23d5da21929258264fec4f3baeb95c8d2dfec08dee4f504d71e0f9dbab3d0](https://explorer-studio.genlayer.com/tx/0xe2c23d5da21929258264fec4f3baeb95c8d2dfec08dee4f504d71e0f9dbab3d0) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-deploy-release-gate | [0xcb3328a445926ac71acdc8d0751d9c54fb05376ceba8f38cf37cd32fab9526e6](https://explorer-studio.genlayer.com/tx/0xcb3328a445926ac71acdc8d0751d9c54fb05376ceba8f38cf37cd32fab9526e6) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-queue-claimed | [0x30cafeb17ca925907611a3739d21f084b192a23bd4baa718348152bf3a7b988b](https://explorer-studio.genlayer.com/tx/0x30cafeb17ca925907611a3739d21f084b192a23bd4baa718348152bf3a7b988b) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-queue-held | [0x28279ace85845876dabaa3281e4c177d4cf2c2d8257db8c4cf4c8cbae2c8f55a](https://explorer-studio.genlayer.com/tx/0x28279ace85845876dabaa3281e4c177d4cf2c2d8257db8c4cf4c8cbae2c8f55a) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-queue-independent | [0xc64d34e8b988b06e687414c0d9edc460ba486a777d926e2594726f60cb29e031](https://explorer-studio.genlayer.com/tx/0xc64d34e8b988b06e687414c0d9edc460ba486a777d926e2594726f60cb29e031) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-claim-before | [0xc4761b04aa54930b6a94dcf8c9c280a6810bf802ad6e3b866b4b9985ed08767b](https://explorer-studio.genlayer.com/tx/0xc4761b04aa54930b6a94dcf8c9c280a6810bf802ad6e3b866b4b9985ed08767b) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-block-notice-like | [0xe8c676b81bcd4959ea230bb980bb3133b93116252488cfe381a319f1f11895d3](https://explorer-studio.genlayer.com/tx/0xe8c676b81bcd4959ea230bb980bb3133b93116252488cfe381a319f1f11895d3) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-reject-blocked-claim | [0xfbc1b21b82325b0bcd30e7673add2b5b459689c81c74ae311232aea0cb793718](https://explorer-studio.genlayer.com/tx/0xfbc1b21b82325b0bcd30e7673add2b5b459689c81c74ae311232aea0cb793718) | Rejected · FINALIZED / ERROR |
| Fixture only · fixture-claim-unrelated | [0x0121376acd31810d406490ebd0036466b81e4d9ecdc8a51434070b5a73775cbb](https://explorer-studio.genlayer.com/tx/0x0121376acd31810d406490ebd0036466b81e4d9ecdc8a51434070b5a73775cbb) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-reassess-parent | [0x96a5d312932e8ed3d014221018f832f05ff2a0ffcac5c6be0a6cf73ffe73576e](https://explorer-studio.genlayer.com/tx/0x96a5d312932e8ed3d014221018f832f05ff2a0ffcac5c6be0a6cf73ffe73576e) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-reject-stale-claim | [0xcc22576c23dffc8f2cb690eedaca9c7d8b8956a7c0397343ba472169b85545de](https://explorer-studio.genlayer.com/tx/0xcc22576c23dffc8f2cb690eedaca9c7d8b8956a7c0397343ba472169b85545de) | Rejected · FINALIZED / ERROR |
| Fixture only · fixture-queue-replacement | [0x0645e386669ffef837a408e06fd17e88fe02dcbf8ad7ae5211f2a500f4319ad6](https://explorer-studio.genlayer.com/tx/0x0645e386669ffef837a408e06fd17e88fe02dcbf8ad7ae5211f2a500f4319ad6) | Executed · FINALIZED / SUCCESS |
| Fixture only · fixture-claim-replacement | [0x182270fcb91c24e02444546d8f37e92a4d04407e1cfc6dca34a077e8f65844b6](https://explorer-studio.genlayer.com/tx/0x182270fcb91c24e02444546d8f37e92a4d04407e1cfc6dca34a077e8f65844b6) | Executed · FINALIZED / SUCCESS |
| register-retraction-source | [0x8f34186e22a02d278cc99403c5060a1d382e3e1f505d7add9f914c41b2ae2658](https://explorer-studio.genlayer.com/tx/0x8f34186e22a02d278cc99403c5060a1d382e3e1f505d7add9f914c41b2ae2658) | Executed · FINALIZED / SUCCESS |
| register-retraction-parent | [0xf93c024d46a4645c407e864ef3f6277cf41286b774ff13341b522e731cfdfebf](https://explorer-studio.genlayer.com/tx/0xf93c024d46a4645c407e864ef3f6277cf41286b774ff13341b522e731cfdfebf) | Executed · FINALIZED / SUCCESS |
| register-retraction-child | [0x6fe4176a0239501dbf740b6689bb0f3346dfb616e07b7cb86046d213cd6cca48](https://explorer-studio.genlayer.com/tx/0x6fe4176a0239501dbf740b6689bb0f3346dfb616e07b7cb86046d213cd6cca48) | Executed · FINALIZED / SUCCESS |
| register-host-policy-source | [0x6e6743118dbd70e3de467f0f8eec6c74108cf5f83189ac54a3edcbace4dbdfaa](https://explorer-studio.genlayer.com/tx/0x6e6743118dbd70e3de467f0f8eec6c74108cf5f83189ac54a3edcbace4dbdfaa) | Executed · FINALIZED / SUCCESS |
| reject-unauthorized-host-preflighted | [0xd5d007a222b0a1b9772fbbbf201bfd8d183e505bb2d1a979b6bdb4c8c243cf88](https://explorer-studio.genlayer.com/tx/0xd5d007a222b0a1b9772fbbbf201bfd8d183e505bb2d1a979b6bdb4c8c243cf88) | Rejected · FINALIZED / ERROR |
| reject-unauthorized-caller-preflighted | [0x4dc6ba56b0bc28650ff0d7fbbd909ab95141c0fb43c938ccbb266547ee0c2240](https://explorer-studio.genlayer.com/tx/0x4dc6ba56b0bc28650ff0d7fbbd909ab95141c0fb43c938ccbb266547ee0c2240) | Rejected · FINALIZED / ERROR |
| queue-retraction-claimed | [0x60874dd36aab1dbf16c43be371331fc0a316c39a28997ec5bad9ada16265360d](https://explorer-studio.genlayer.com/tx/0x60874dd36aab1dbf16c43be371331fc0a316c39a28997ec5bad9ada16265360d) | Executed · FINALIZED / SUCCESS |
| queue-retraction-held | [0x3ea260cff5f566bdc33d5bf5558133363a6bc3f4aa404f3ab7a3b2196b12af2a](https://explorer-studio.genlayer.com/tx/0x3ea260cff5f566bdc33d5bf5558133363a6bc3f4aa404f3ab7a3b2196b12af2a) | Executed · FINALIZED / SUCCESS |
| claim-retraction-before-notice | [0x43a4da0aad69b01c76a88b8a593b306695f2949dcaca29f8f980ebc5928767cc](https://explorer-studio.genlayer.com/tx/0x43a4da0aad69b01c76a88b8a593b306695f2949dcaca29f8f980ebc5928767cc) | Executed · FINALIZED / SUCCESS |
| retraction-notice-attempt-1 | [0x784e44e1a65d561903a8020e384f37085da465ad53585b6fcee7bea2f6ba9999](https://explorer-studio.genlayer.com/tx/0x784e44e1a65d561903a8020e384f37085da465ad53585b6fcee7bea2f6ba9999) | Executed · FINALIZED / SUCCESS |
| reject-retraction-held-claim | [0x517be4eba7a982c3fe078dc2885879051fe134a12026dcb78675a57546554a87](https://explorer-studio.genlayer.com/tx/0x517be4eba7a982c3fe078dc2885879051fe134a12026dcb78675a57546554a87) | Rejected · FINALIZED / ERROR |

## Limits and unproven claims

StudioNet is a hosted simulator, not a production chain. Grant instructions, owners and recipients are synthetic. The authentic clinical publications/retraction/correction are real public records, but the simulated grant purpose and entitlement are not real. Live owner reassessment did not reach SUPPORTED; successful recovery is fixture-only. Contest/overturn, publisher reversal, destination identity and cryptographic publisher signatures are not proven by this milestone. ReleaseGate does not release money.
