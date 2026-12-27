---
type: decision
id: M3-Q37
module: M3
status: decided
raised_by: coder
raised_on: 2026-12-24
blocks: []
recommendation: "B — a signed, append-only transparency log with independent witnesses"
decision: "B — a signed, append-only transparency log with independent witnesses"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-25
---
# Q37 — How is the custodian's slip book protected against tampering?

**Why it matters (plain words):** Each line of the book carries the fingerprint of the line before it, so an edited old line is caught. Nothing protects the
last line. Tested on 2026-12-25: its gold amount can be changed unnoticed, and deleting it before the slip is posted offers the same slip number again.

**Blocks:** the T8 spec §6 (slip book) · **Does not block:** Q33, Q35, DBG-04

## Options
- **Option A — Local checks only.** Compare the last line with the slip file and the chain. · *Cost:* small · *Risk:* someone who controls both the book and
  the files can still hide an unposted slip.
- **Option B — Production protocol: a signed transparency log with witnesses.** · *Cost:* new signing service, log, witnesses and monitoring · *Risk:* needs
  independent parties; more to operate.

## Recommendation
**Option B.** Fahad asked for the industry or production-level protocol, not a milestone version.

## Decision
**Option B.** (Fahad Naseer, 2026-12-25: "That's how it will be done")

1. **Reserve the number first.** The next `seq` is saved durably before signing and never reused, even after a crash.
2. **Sign inside secure hardware (HSM).** The signing service refuses two different slips with one `seq`.
3. **Two people.** One prepares the slip; another checks it against the vault record and approves.
4. **Link the slips.** Each signed slip contains the fingerprint of the previous one. A void is a signed entry, never a deletion.
5. **Sign the whole book.** After each entry the custodian signs a checkpoint: entry count plus Merkle root. This protects the last line.
6. **Witness before release.** Independent witnesses check that the checkpoint only extends the last one, then co-sign. Without enough witness signatures no slip is accepted.
7. **Anchor and store.** Checkpoints go on chain; copies go to storage that cannot be overwritten.
8. **Monitor and audit.** Book, slips and chain are compared continuously. A mismatch stops new minting. An outside auditor counts the physical gold.

**Limit:** no cryptography proves the gold is in the vault. Only the physical audit in step 8 does.

**References, to be checked by the Researcher before citing:** RFC 9162 (transparency log), FIPS 204 (ML-DSA), FIPS 140-3 (HSM), NIST SP 800-57 (key management),
RFC 3161 (timestamps, optional).

## For the Researcher to settle in the spec
> Settled in the [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]] §1, except the timing, which is [[Questions/Q38 - When do we build the slip book protocol|Q38]].

- How many witnesses, who they are, and how many signatures are enough. If Fahad runs them all, say that it only demonstrates the design.
- Whether witness signatures are checked off chain, like clause 1 (ADR 0027), or enforced by the contract. Contracts are immutable (ADR 0025), so settle this **before the public deployment**.
- Which HSM can sign ML-DSA-65, or what stands in for one.
- The slip format change for step 4, and whether M9's Merkle anchoring carries the checkpoints.
- When it is built. Fahad has not set this.

Up: [[Open Questions for Fahad]] · Related: [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]], [[Specs/T8 - Custodian Attestation Portal Spec|T8 spec]] §6, [[Questions/Q35 - What happens when a voided slip is posted anyway|Q35]]
