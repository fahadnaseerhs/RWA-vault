<div align="center">

<img src="docs/assets/qora-banner.png" alt="QORA: tokenised gold, with a proof of reserve signed to withstand quantum computers" width="100%">

<br>

[![CI](https://github.com/fahadnaseerhs/RWA-vault/actions/workflows/ci.yml/badge.svg?branch=feat/finance-modules)](https://github.com/fahadnaseerhs/RWA-vault/actions/workflows/ci.yml)
![Solidity 0.8.26](https://img.shields.io/badge/Solidity-0.8.26-000000?labelColor=000000&color=d9b14a)
![Rust 1.81](https://img.shields.io/badge/Rust-1.81-000000?labelColor=000000&color=d9b14a)
![Node 22](https://img.shields.io/badge/Node-22-000000?labelColor=000000&color=d9b14a)
[![Licence GPL-3.0](https://img.shields.io/badge/Licence-GPL--3.0-000000?labelColor=000000&color=d9b14a)](LICENSE)

[How it works](#how-it-works) · [Status](#status) · [Get started](#get-started) · [Tests](#tests) · [Repository](#repository) · [Documentation](#documentation)

</div>

---

**QORA (repository name: RWA-Vault) turns a gold bar in a vault into tokens that people can hold.** One token is one fine gram. New tokens can only be issued while a custodian's signed statement shows enough gold to cover them, and that signature uses ML-DSA-65, a standard designed to resist quantum computers.

It is a university final year project. It uses test networks and a **simulated custodian**. No real gold or money is involved.

## Why

Gold tokens rest on one promise: _the gold is really there_. Today that promise is usually signed with elliptic-curve cryptography, which a large quantum computer could forge. Post-quantum signatures close that gap, but they are too large to check cheaply inside a smart contract.

QORA checks the custodian's post-quantum signature **off the chain** and stores the **fingerprint of the signed statement on the chain**. Anyone with the statement can check the signature and match it to that fingerprint.

## How it works

```mermaid
flowchart LR
    C["Custodian<br/>weighs the bar, signs<br/>a reserve statement<br/>(ML-DSA-65)"]
    S["Submitter<br/>posts the statement<br/>and its fingerprint"]
    A["Agent<br/>checks the signature,<br/>admits the bar"]
    T["Gold token<br/>1 token = 1 fine gram"]
    I["Approved investor"]
    P["Public gold registry<br/>anyone can look"]

    C --> S --> A --> T --> I
    A -.-> P
    T -.-> P

    classDef gold fill:#000000,stroke:#d9b14a,color:#ffffff
    class C,S,A,T,I,P gold
```

Four checks protect every bar:

| Check     | Rule                                                                         |
| --------- | ---------------------------------------------------------------------------- |
| Signature | The statement was signed by the custodian's registered key                   |
| Order     | Its number is higher than the last one, so an old statement cannot come back |
| Backing   | The reserve covers every token issued, never a fraction                      |
| Freshness | The valuation is recent (24 hours for gold) and not dated in the future      |

If a statement goes stale or a bar is frozen, **new issuing stops, and investors can still transfer what they hold**. Only approved wallets can receive tokens (ERC-3643). The submitter and the agent must be two different addresses, and contract ownership is designed for a wallet that needs two of three keys. The contracts cannot be upgraded.

> [!NOTE]
> The custodian's statement is the post-quantum part. Ordinary blockchain transactions still use the network's own ECDSA signatures.

## Status

As of 27 December 2026. **Nothing is deployed on a public network yet.** The public test deployment on Arbitrum Sepolia comes next.

| Module                       | What it does                                           | State                                                                       |
| ---------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------- |
| **M0** Foundation            | Workspace, local network, automatic checks             | Mostly done                                                                 |
| **M1** Post-quantum core     | Six algorithms in Rust, Node.js and the browser        | Stages 0 to 3 done; conformance testing in review                           |
| **M2** Keys and envelopes    | Signed message format and key registry                 | Outline only                                                                |
| **M3** Registry & compliance | Gold registry, permissioned token, onboarding, screens | Contracts and tools work locally; screens and public deployment in progress |
| **M4 to M9**                 | Vault, oracle, risk, lending, settlement, anchoring    | Planned                                                                     |
| **M10** Client apps          | Investor and lender app                                | Planned; each module builds its own screens                                 |
| **M11** Evaluation           | Benchmarks for the thesis                              | Planned                                                                     |

<details>
<summary><b>The four milestones</b></summary>

<br>

| Milestone | Proof                                                           |
| --------- | --------------------------------------------------------------- |
| **MS1**   | A gold bar is registered and tokenised against a signed reserve |
| **MS2**   | A PKR 5,000 deposit gets a receipt that can be checked offline  |
| **MS3**   | A loan against gold survives a price drop with no bad debt      |
| **MS4**   | Benchmarks answer the research questions                        |

</details>

<details>
<summary><b>The six post-quantum algorithms</b></summary>

<br>

| Algorithm         | Kind         | Planned use                  | Standard                    |
| ----------------- | ------------ | ---------------------------- | --------------------------- |
| ML-DSA-65         | Signature    | Custodian reserve statements | FIPS 204                    |
| ML-DSA-44         | Signature    | Everyday operations          | FIPS 204                    |
| Falcon-padded-512 | Signature    | Small client signatures      | Selected by NIST, not final |
| SLH-DSA-SHA2-128s | Signature    | Offline root key             | FIPS 205                    |
| ML-KEM-768        | Key exchange | Encrypted messages           | FIPS 203                    |
| ML-KEM-1024       | Key exchange | Higher-security messages     | FIPS 203                    |

</details>

## Screens

Every person in the process gets a screen. The look is black, with gold used only for gold and the main action.

| Screen               | For                                | Where                | State            |
| -------------------- | ---------------------------------- | -------------------- | ---------------- |
| Public gold registry | Anyone, no wallet needed           | `apps/gold-registry` | Built            |
| Onboarding console   | The submitter and the agent        | `apps/ops-console`   | Built, in review |
| Investor approval    | The person who approves investors  | `apps/ops-console`   | Built, in review |
| Deploy               | The person who puts contracts live | planned              | Next             |
| Custodian desk       | The vault that holds the gold      | planned              | Next             |
| Owner approvals      | The three key holders              | planned              | Next             |

## Get started

You need Node 22, pnpm 9 and [Foundry](https://book.getfoundry.sh/) 1.7.1. Rust 1.81 is needed for the post-quantum core. Or open the folder in VS Code and choose **Reopen in Container**. On Windows, use Git Bash.

```bash
git clone --recurse-submodules https://github.com/fahadnaseerhs/RWA-vault.git
cd RWA-vault
corepack enable
pnpm install
pnpm contracts:build
```

To put a gold bar on a local network and see it in the public registry, follow **[How to Run Module 3](RWA%20Vault/Module%203%20-%20Registry%20%26%20Compliance/Running/How%20to%20Run%20Module%203.md)**. Then start the page:

```bash
pnpm --filter @rwa-vault/gold-registry typecheck   # builds the shared packages once
pnpm --filter @rwa-vault/gold-registry dev         # http://localhost:5174
```

## Tests

| Command                                    | Checks                                                     |
| ------------------------------------------ | ---------------------------------------------------------- |
| `pnpm contracts:test`                      | Every contract rule, with fuzzing and invariants           |
| `pnpm contracts:fmt` and `pnpm abis:check` | Contract formatting, and that the apps match the contracts |
| `pnpm pq:addon`, then `pnpm test:onboard`  | Onboarding, including forged and mismatched statements     |
| `pnpm test:custodian`                      | The custodian's signing book: edits, reuse, crashes        |
| `pnpm --filter @rwa-vault/ui test`         | Shared screen parts and colour contrast                    |

Always use `pnpm contracts:test` instead of a bare `forge test`, which overwrites the gas record with wrong numbers. The checks that run on GitHub are in [`ci.yml`](.github/workflows/ci.yml).

## Repository

```text
apps/
  gold-registry/      public registry page
  ops-console/        onboarding console
  client/             investor and lender app (planned)
contracts/            Solidity contracts, deploy scripts and tests
packages/
  pq-core/            post-quantum cryptography (Rust, WebAssembly, TypeScript)
  ui/                 QORA's shared look and screen parts
  types/              shared types and contract interfaces
  envelope-codec/     signed message format (outline)
scripts/
  onboard/            onboarding tools
  custodian/          custodian signing tools
services/             back-end services (outlines)
eval/                 thesis measurements
docs/                 proposal, manuals, decisions
RWA Vault/            project notes (open in Obsidian)
```

## Documentation

- [Documentation index](docs/README.md): proposal, defence deck, manuals and reports
- [Decision records](docs/adr/README.md): what was decided and why
- [Contributing](CONTRIBUTING.md): setup, branches and commit rules
- [Project notes](RWA%20Vault/00%20Dashboard%20-%20Project%20Command%20Center.md): tasks, specs and progress

## Licence

[GPL-3.0](LICENSE). This is research software for test networks. It has not been audited and must not hold real assets.
