---
type: spec
task: T9
module: M3
status: ready to code
researcher: Claude (Researcher role)
depends_on: ["Q41", "T5.4", "T6.4", "T8.3"]
tags: [rwa-vault, m3, t9, spec, screens]
updated: 2026-12-27
---
# 🌙 T9 — One connected dashboard, and a deployment with three approvals

**In plain words.** Today the work is like visiting seven offices in seven buildings and carrying the papers between them yourself. The dashboard is one front desk: it knows who you are, holds the papers, and says "next, this person does this". Decision: [[Questions/Q41 - Is the dashboard built before the public deployment|Q41]].

## 1. What was hard in the rehearsal (2026-12-27)
| Trouble | Cause in the code |
|---|---|
| Three addresses: 5173, 5174, 5175 | three separate programs |
| Nothing says what comes next, or who does it | each page knows only its own steps |
| F5 and "Browser wallet" after every change of account | `connect()` in `apps/ops-console` reads the account once |
| Lot and slip files loaded again and again | `Wizard` keeps them in React memory only |
| Slip downloaded, then uploaded | the desk only offers a download |
| Seven addresses pasted by hand | the Deploy form remembers no people |
| Links copied between people who share one browser | `requestLink`, `ownerLink` are the only way to pass work on |
| Other pages must be loaded again after a deployment | deployments are read with `import.meta.glob` at build time |
| Practice network and chain set up by hand | no page adds or switches the network |
| Owner 2 needed ETH | the owner who carries out an action pays for it |

## 2. How many approvals, before and after
| Part | Today: paid + free signature | After stage 2 | With MetaMask batches (stage 3) |
|---|---|---|---|
| Deploy | 13 + 2 | **1 + 2** | 1 + 2 |
| Approve one investor | 3 + 2 | 3 + 2 | **2 + 2** |
| Add the lot and mint | 5 + 2 | **3 + 0** | **2 + 0** |
| **Total** | **21 + 6** | **7 + 4** | **5 + 4** |

The custodian still weighs and signs in the desk; that is not a wallet approval.

## 3. What was proved (scratch prototype, nothing public was sent)
One call to Multicall3 creates the owner wallet and all ten contracts, then carries out the owners' batch. The app's own `plan.ts`, `safe.ts` and `owner-calls.ts` built the data.

| Check | Result |
|---|---|
| Local chain, one transaction | success, 13.34 M gas, 64,068 bytes |
| Afterwards | name Zaiver, open, owner wallet 2 of 3, lot PENDING and connected to the token, supply 0 |
| Owner wallet's short agent role | gone from the token and the lot registry |
| Multicall3 holds the agent role on the token | no |
| One owner's signature; one owner and a stranger | refused, nothing created |
| The same call again | refused |
| Read-only estimate on public Arbitrum Sepolia, throwaway keys | accepted, 13.47 M gas; both bad signature cases refused |

**Limits.** Arbitrum's documents give 32 M gas for a block and 95,000 bytes for a transaction. We use 42 % and 67 %. The byte figure is documented for the sequencer in general, not for Sepolia by name.

**Why it works.** Every constructor takes its owner as an argument, so it does not matter who creates the contract. Addresses made with CREATE2, and the Safe's address, are known beforehand. So the owners can sign first, with Safe nonce 0.

**Not proved.** MetaMask showing a 64 KB transaction; a real public send; every row marked "to test" in §6.

## 4. Design
### 4.1 One program, one address
- `apps/ops-console` becomes the dashboard at `http://localhost:5173`. One command starts it and the custodian desk: `pnpm moonlight` (practice) or `pnpm moonlight --network public`. In practice it also starts the saved practice chain, if port 8545 is free.
- The gold registry page becomes a tab. Its `App` takes the chain as a property instead of `VITE_CHAIN_ID`. `apps/gold-registry` stays as the read-only site for the public.
- **The custodian desk stays its own program on 5175.** It holds the ML-DSA-65 key; the wallet page must never be able to reach it (T8.6). The dashboard shows a "Custodian" card with a link.

### 4.2 The next step, read from the chain
A pure function `nextStep(facts)` returns the person, the action and the page. The first true row wins:

| # | Fact on the chain or disk | Who | Next |
|---|---|---|---|
| 1 | people or lot not filled in | Agent | Fill in the people and the lot |
| 2 | no custodian key registered (public: not committed) | Custodian | Make and register the key |
| 3 | no deployment, fewer than 2 owner signatures | Owner | Sign the setup |
| 4 | no deployment, 2 signatures | Agent | Create everything |
| 5 | a request without an identity | Investor | Create the identity |
| 6 | identity without the officer's signatures | KYC officer | Approve |
| 7 | signed claim not on the identity | Investor | Accept the approval |
| 8 | claim held, not `isVerified` | Agent | Register the investor |
| 9 | no slip file newer than the last sequence used, or it is over 24 hours old | Custodian | Weigh and sign |
| 10 | slip not posted | Submitter | Post the slip |
| 11 | posted, not admitted | Agent | Admit |
| 12 | LIVE, supply below the planned amount | Agent | Mint |
| 13 | FROZEN | two Owners | Unfreeze |
| 14 | none of these | — | "Everything is done" and the public links |

The screen has a progress line, one large "Next" card, and the roles on the left. Any page can still be opened by hand. Look: the Moonlight design, unchanged.

### 4.3 The wallet
- Listen to `accountsChanged` and `chainChanged`. The page then changes the role by itself; no F5.
- Compare the account with the people of the plan, and say "Choose Owner 2 in MetaMask" when it is wrong.
- `wallet_switchEthereumChain`, and `wallet_addEthereumChain` for the practice network. Only 31337 and 421614.

### 4.4 Things are typed once
- **People:** choose from the accounts MetaMask has shared. Kept in the browser, per network. Public addresses only.
- **Lot:** a form instead of a JSON file, checked by the existing `onboarding.ts` schema. The JSON file can still be loaded.
- **Slip:** the desk also writes the signed slip to `contracts/.onboard/slips/<chainId>/` (gitignored). The dashboard's local helper lists that folder. It reads **no** other custodian folder. The page checks the signature as it does now.
- **Requests:** saved in the browser, so the next person finds them. Links stay for people on another computer.
- **Deployment:** read from the helper after saving, so all pages use it at once.

### 4.5 One-transaction deployment
1. The page works out all addresses and shows them with the owner actions in plain words.
2. Two owners sign. Nothing exists yet.
3. The agent sends one transaction to Multicall3 (`0xcA11bde05977b3631167028862bE2a173976CA11`), which uses the CREATE2 deployer (`0x4e59b44847b379578588920cA78FbF26c0B4956C`). Any failure undoes everything.
4. The existing 32 checks run, the addresses are saved.

The owners' batch has the ten calls of today and seven more: owner wallet becomes token agent → `unpause` → role removed; owner wallet becomes registry agent → `register` the lot → `setTokenFor` → role removed.

**What changes in trust:** the owners now register the lot and open the token, in place of the agent. They could already do this, because they appoint agents. It still takes 2 of 3. It needs a decision record before the public deployment; claim the number by file when the work starts.

### 4.6 Owners need no ETH
A Safe accepts `execTransaction` from anyone who brings enough signatures. So the agent carries out owner actions and pays; owners only sign.

## 5. Work for the Coder, in this order
| Task | Content | Done when |
|---|---|---|
| **T9.1** | One command, one address, registry as a tab (4.1) | AC-1, AC-2 |
| **T9.2** | Wallet and network follow by themselves (4.3) | AC-3 |
| **T9.3** | Next-step card (4.2) | AC-4 |
| **T9.4** | Typed once (4.4), agent carries out owner actions (4.6) | AC-5, AC-6 |
| **T9.5** | One-transaction deployment (4.5) | AC-7 to AC-10 |
| **T9.6** | MetaMask batches, optional (§6) | AC-11 |

T9.1 to T9.4 change no contract and no transaction, apart from who carries out an owner action. **No Solidity contract in `contracts/src` changes in any stage.** `DeployM3.s.sol` and the shared fixture `owner-calls.json` follow T9.5.

### Acceptance criteria
1. One command starts everything; one address reaches every page. The desk opens from its card.
2. The dashboard's code cannot read the custodian's private folder; a test asks the helper for it and is refused.
3. Changing the account or network in MetaMask changes the page without F5. Another network is refused.
4. `nextStep` has a test for each row of 4.2, and the card names the person and the action.
5. A full practice run needs no address pasted, no file loaded and no link copied. F5 at any step loses nothing.
6. An owner with 0 ETH can take part in every owner action.
7. Practice deployment: 2 signatures and 1 transaction; the 32 checks pass; the lot is PENDING and connected.
8. One signature, a stranger's signature, or a changed call: refused, and no contract exists.
9. A test fails above 90,000 bytes or 25 M gas.
10. Closing the page after sending finds the result again, and never sends twice.
11. If the wallet has no batches, the steps run one by one with the same result.
12. All present tests stay green.

## 6. To test before it is relied on
| Question | If the answer is no |
|---|---|
| Does MetaMask show and send a 64 KB transaction? Try in practice **first**, before building T9.5 | split into two or three transactions |
| Does MetaMask let a site ask any connected account, without selecting it? | the page asks the person to choose the account |
| `wallet_sendCalls` on Arbitrum Sepolia. MetaMask's documents list it. It changes the account into a smart account (EIP-7702) after a question | stay with stage 2: 7 approvals |

T9.6 is not needed for the public deployment. Admit and mint would be one approval, and creating the identity and accepting the claim another.

## 7. What must not change
- One wallet, one role. The submitter and the agent stay two addresses (D3), so posting and admitting stay two approvals.
- Two of three owners. The slip is checked in the page. No private key is typed anywhere.
- Fahad's yes before anything public.

## Sources
[MetaMask batch transactions](https://docs.metamask.io/wallet/how-to/send-transactions/send-batch-transactions/) · [EIP-5792](https://eips.ethereum.org/EIPS/eip-5792) · [Arbitrum chain parameters](https://developer.arbitrum.io/build-decentralized-apps/reference/chain-params) · [Arbitrum sequencer](https://docs.arbitrum.io/sequencer) · our code at `6055fba`

Up: [[Tasks/T9 - Connected Dashboard]] · Related: [[Specs/T5.4 - Deploy Screen Spec]], [[Specs/T6.4 - Screens Plan]], [[Specs/T8.6 - Custodian Research and Desk Design]]
