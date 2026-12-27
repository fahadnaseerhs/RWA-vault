---
type: spec
task: T8
module: M3
status: ready to code (T8.3 surface: screen, Q32 changed 2026-12-26)
researcher: Claude (Researcher role)
depends_on: ["T5.2", "Q32", "C1=A"]
tags: [rwa-vault, m3, t8, spec]
updated: 2026-12-26
---
# 🧭 T8 — The custodian's desk: who says the gold is there, and how

**In plain words.** Every morning a vault-keeper opens the safe, weighs the bars and signs a slip: *"Lot 002, 999.9 fine
grams, slip number 14, weighed at 09:00."* They hand the slip over. They do not issue tokens and they never touch the
platform's computers. T8 builds that desk: the pen (a signing key), the slip (the attestation), and the slip book, which
stops anyone from writing two number 14s.

**Inherited:** the custodian is simulated by the project, behind a role of its own (C1 = A, [[Open Questions - Custody & Tokenisation]]);
ML-DSA-65 for reserve attestations (ADR `0013`); checked off-chain, hash stored on-chain (ADR `0027`); one custodian
signer for MS1 (Q17); τ = 24 h (ADR `0018`).

## 1. What is on disk

| Piece | State |
|---|---|
| Sign and verify ML-DSA-65 | ✅ pq-core |
| Envelope format and verifier | ✅ [[Specs/T6.1a - Onboarding Script Spec\|T6.1a]] §2.2–2.3; interim until M2's codec exists |
| A signer | ⚠️ `make-fixture-attestation.mjs`: devnet only, and the operator **types** `--seq` and the reserve |
| Committed custodian public key | ⚠️ its own note says `"DEVNET FIXTURE custodian key"` (`contracts/script/input/custodian.json`) |
| Sequence record (T8.5) | ❌ nothing |
| A way to re-attest an asset that is already LIVE | ❌ **nothing.** Onboarding prints "already live" and exits |

The last row matters most. τ is 24 hours. One day after onboarding, minting stops, **as designed**, and today no command
can start it again. Transfers and exits are not affected (ADR `0021`).

## 2. T8.1 — The ceremony

| Step | Who | Does |
|---|---|---|
| 0, once | Custodian | Generates the key **on their own machine**; hands over the public key and its hash in person |
| 0, once | Operator | Commits the `.pub` and hash; reads the hash back to the custodian to confirm |
| 1 | Custodian | Weighs the lot: gross weight × fineness = fine grams, rounded **down** (T0.7 §6) |
| 2 | Custodian | Opens the slip book; the tool gives the next number |
| 3 | Custodian | Reads the summary on screen, then signs. The tool writes the envelope and the book entry |
| 4 | Submitter | Verifies the signature, posts the record on-chain |
| 5 | Agent | Verifies the file again, compares every field on-chain, admits |

At MS1 the custodian is one of us playing the part. **What makes it honest is a separate folder and key, a separate
person where possible, and saying so out loud.**

**Daily routine:** repeat 1–5 for each live lot before 24 hours pass. Aim for every 20 hours, so one late morning does
not stop minting.

## 3. T8.2 — Making and submitting the envelope

**Key generation.** [FIPS 204](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf) §3.6.1 requires a fresh seed from
an approved random generator of at least 192-bit strength for ML-DSA-65. Sizes (Table 2): public key 1952 bytes, private
key 4032, signature 3309. Signing is hedged (randomised) by default; keep that.

**The envelope stays as T6.1a defined it.** Three known limits, none worth a format change now:

| Limit | Consequence | Decision |
|---|---|---|
| The source contract's address is not signed | After a redeploy on the same chain, an old envelope could be posted again | τ limits it to 24 h. Bind the address when M2's envelope replaces this one |
| The custodian's id is not signed | Irrelevant with one custodian | same |
| pq-core signs with an empty context string | Separation from other uses of the key relies on the message's own `format` field | One key, one use. Fix a context string together with M2; an [IETF draft](https://www.ietf.org/archive/id/draft-connolly-cfrg-ml-dsa-security-considerations-02.html) recommends a fixed one per protocol |

**Submitting is its own command,** run by the submitter with only `M3_SUBMITTER_PK`:
`pnpm m3:attest submit <file>`. It verifies the signature, checks the chain id, checks the sequence, posts, reads back.
Onboarding then finds the record already there ([[Specs/T5.2 - Role Assignment and Multisig Spec|T5.2]] §3.3).

**Re-attesting:** `pnpm m3:attest admit <file>`, run by the agent: the same comparison, then
`admit(assetId, 0)`. For a LIVE asset the contract ignores `intendedSupply` (`AssetRegistry.sol:170` tests it only for
PENDING). The command must refuse if the asset is **not** LIVE, because a first admission with 0 would skip clause 3.

## 4. T8.3 — The custodian's tool

**Decided 2026-12-26: the custodian uses a screen, not a command line** ([[Questions/Q32 - Is the custodian portal a command line or a screen for MS1|Q32]], [[Specs/T6.4 - Screens Plan|Screens plan]]). The commands below are the engine behind it; the refusals in the table apply to the screen too.

| Command | Does | Refuses when |
|---|---|---|
| `custodian keygen` | writes the private key outside the repo, prints the public key hash | a key already exists there, or the path is inside the git repo |
| `custodian sign --asset --gross --fineness` | computes fine grams, takes the next number, shows the summary, asks for "yes", writes envelope + entry | lot unknown, fineness missing, book fails its check |
| `custodian verify <file>` | re-checks a file against the public key | wrong key, chain or asset |
| `custodian book <asset>` | prints the slip book and compares it with the chain | — |

**A lot is known** when it is registered on chain, has a slip book, is listed in `lots.json`, or matches `--lot-file` (accepted by Fahad, 2026-12-25).
**It does not accept `--seq` or `--reserve`.** A typed number is how two slips get the same one.
**Windows key protection:** `make-fixture-attestation.mjs:39` relies on file mode `0600`, which Windows does not enforce.
Say so in the tool's output and keep the key in a user-only folder.

## 5. T8.4 — Key separation

- The operator's machine holds the custodian's **public** key only. No operator command opens a private custodian key.
- The custodian has no chain address, so there is nothing on-chain to confuse with the operator.
- On-chain, the separation is submitter ≠ agent ≠ owner ≠ KYC issuer (T5.2).
- **Rotation:** new key → commit the new `.pub` and hash in one reviewed commit → next envelope uses it, sequence
  **continues**. Old envelopes then fail against the new key, which is right; their hashes stay on-chain.
- **Stolen key:** the thief can sign a false slip but not post it. Stop accepting the key, rotate, re-attest with a higher
  number.

## 6. T8.5 — The slip book: where `seq` comes from

> **Protection against tampering:** Q37 replaces the local-only book described here with a witnessed log. How and where it is built: [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]].
> The rules below apply until each stage of that spec lands.

T0.7 §4.1 fixed the meaning: `seq` counts attestations **for one asset**, starts at **1**, and is not M2's envelope nonce.

**Rule:** the custodian's book is the source of the number; the chain is the check.

One append-only file per asset, on the custodian's side, one JSON line per slip:
`{ "seq": 14, "assetRef": "gold-lot-002", "reserve": "999900000000000000000", "valuationTs": 1798000000, "envelopeHash": "0x…", "prevHash": "0x…", "status": "signed" }`

`prevHash` is the hash of the previous line, so an edited or missing line shows up. A later `submitted` or `void` status is
a **new line** that names the same `seq`, never an edit.

**Next number** = highest `seq` in the book + 1, or 1 for a new book. Before signing, compare with the chain
(`latest(assetId).seq` at the source, `lastSequenceOf` at the registry):

| Book's highest `B`, chain's highest `C` | Meaning | Do |
|---|---|---|
| `B == C` | in step | sign `B + 1` |
| `B > C` | a slip was signed but not posted | post it, or mark it `void`; then sign `B + 1`. **Never reuse a number.** A gap is legal |
| `B < C` | the chain has a slip the book does not | **Stop.** Book lost, or someone else signed. A human investigates |
| same `seq`, different hash | two slips with one number | **Stop.** Treat as a key incident |
| the chain's latest `seq` is marked `void` in the book | a cancelled slip was posted anyway | **Stop: `VOID_SLIP_ON_CHAIN`.** Name the number and both reserves on screen. Sign nothing until a person acknowledges it; then sign `B + 1` with the true weight (ASK-3, Fahad, 2026-12-25) |

**If the book is lost:** rebuild it from the source's `AttestationSubmitted` events, which carry the sequence, reserve,
date and hash.

## 7. Behaviour table

| Situation | What must happen |
|---|---|
| Bar removed, reserve falls below supply | Sign the true lower number. Accepted, `UnderReserve` emitted, mints stop, transfers continue (ADR `0019` §3). **The tool must not discourage an honest low number** |
| Reserve is zero | Allowed. "Zero" is information |
| Slip older than 24 h | Refused at admit. Weigh again and sign a new number; never re-date the old slip |
| Clock ahead of the chain | Refused as a future date; wait or fix the clock |
| Custodian unavailable for a day | Minting pauses by itself. No one signs on their behalf |

## 8. Acceptance criteria
- **AC-T8-1** On a machine with no fixture key: keygen → sign → submit → admit → LIVE, using three separate keys.
- **AC-T8-2** The tool rejects `--seq` and `--reserve`, and refuses a key path inside the repo.
- **AC-T8-3** Each row of the §6 table has a test; both "Stop" rows sign nothing.
- **AC-T8-4** Editing one line of a book is detected on the next command.
- **AC-T8-5** 24 h + 1 s after admission a mint is refused; after re-attestation it succeeds; a transfer works throughout.
- **AC-T8-6** `m3:attest admit` on a PENDING asset is refused.
- **AC-T8-7** Onboarding and submitting succeed with the custodian's private key absent from the machine.
- **AC-T8-8** After a rotation, an envelope from the old key fails and one from the new key with the next number passes.
- **AC-T8-9** Every custodian screen and receipt says "simulated custodian".
- **AC-T8-10** The commands run on Windows (T7 B2).
- **AC-T8-11** `m3:attest submit` and `admit` without `--broadcast` run every check, print what would be sent and send nothing; the chain is
  unchanged. With `--broadcast` they send. (ASK-1, Fahad, 2026-12-25)
- **AC-T8-12** Sign, void, then post the voided file: `book` and `sign` both stop with `VOID_SLIP_ON_CHAIN` and a non-zero exit, and nothing is
  written. Acknowledging it adds a new book line with a reason, never an edit; only then can the next number be signed. The
  check covers both the source's and the registry's latest `seq`. (ASK-3, Fahad, 2026-12-25)

## 9. Handoff
⌨️ Coder, after T5.2: the slip book as a pure module with tests → `custodian` commands → `m3:attest submit` → `m3:attest admit`.
Reuse the verify code in `scripts/onboard/lib.mjs`; do not write a second verifier. Leave the fixture generator for tests.

Up: [[Tasks/T8 - Custodian Attestation Portal]] · Related: [[Specs/T0.7 - Reserve Attestation Source]], [[Specs/T5.2 - Role Assignment and Multisig Spec]]
