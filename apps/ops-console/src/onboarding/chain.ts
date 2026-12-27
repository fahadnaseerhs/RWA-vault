/**
 * The lot screens' only contact with the chain: one snapshot reader and five writes (register,
 * submitAttestation, admit, mint, freeze). There is deliberately nothing else here (AC-14). The
 * owner's `setTokenFor` is shown as calldata for the multisig and never sent.
 */
import {
  assetRegistryAbi,
  custodianAttestationSourceAbi,
  identityRegistryAbi,
  tokenAbi,
} from "@rwa-vault/types";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Abi,
  type Account,
  type Address,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Deployment } from "./deployments.js";
import { ANVIL_CHAIN_ID } from "./custodian.js";
import type { AssetSnapshot, AssetStateValue } from "./logic.js";
import { SignerRefused, writer, type OnSent } from "./send.js";

export { ChainRevert, SignerRefused } from "./send.js";

export interface AttestationArgs {
  readonly assetId: Hex;
  readonly reserve: bigint;
  readonly seq: bigint;
  readonly valuationTs: bigint;
}

export interface OnboardingChain {
  readonly chainId: number;
  readonly deployment: Deployment;
  readonly signer: Address;
  isVerified(wallet: Address): Promise<boolean>;
  snapshot(assetId: Hex): Promise<AssetSnapshot>;
  register(assetId: Hex, metadataHash: Hex, slug: string, onSent?: OnSent): Promise<Hex>;
  submitAttestation(att: AttestationArgs, envelopeHash: Hex, onSent?: OnSent): Promise<Hex>;
  admit(assetId: Hex, intendedSupply: bigint, onSent?: OnSent): Promise<Hex>;
  mint(to: Address, amount: bigint, onSent?: OnSent): Promise<Hex>;
  freeze(assetId: Hex, reason: string, onSent?: OnSent): Promise<Hex>;
}

export type SignerChoice =
  | { readonly kind: "injected"; readonly provider: EIP1193Provider }
  | { readonly kind: "anvil-dev-key"; readonly rpcUrl: string; readonly privateKey: Hex };

/** A wallet on a chain that has a deployment. Which roles it may play is for the caller. */
export interface Connection {
  readonly pub: PublicClient;
  readonly wallet: WalletClient;
  readonly chainId: number;
  readonly deployment: Deployment;
  readonly signer: Address;
}

/** Opens the wallet. The anvil dev key is accepted on chain 31337 only (T6.1b point 4). */
export async function openWallet(
  choice: SignerChoice,
  deploymentFor: (chainId: number) => Deployment | undefined,
): Promise<Connection> {
  let transport: Transport;
  let account: Account | Address;
  if (choice.kind === "injected") {
    transport = custom(choice.provider);
    const [addr] = (await choice.provider.request({ method: "eth_requestAccounts" })) as Address[];
    if (!addr) throw new SignerRefused("The wallet returned no account.");
    account = addr;
  } else {
    transport = http(choice.rpcUrl);
    account = privateKeyToAccount(choice.privateKey);
  }
  const pub = createPublicClient({ transport });
  const chainId = await pub.getChainId();
  const deployment = deploymentFor(chainId);
  const problem = networkProblem(choice.kind, chainId, deployment);
  if (problem || !deployment) throw new SignerRefused(problem);
  const wallet = createWalletClient({ account, transport });
  const signer = typeof account === "string" ? account : account.address;
  return { pub, wallet, chainId, deployment, signer };
}

/** Connects with one of the two Tier 1 keys, agent or submitter (D3); never the owner's. */
export async function connect(
  choice: SignerChoice,
  deploymentFor: (chainId: number) => Deployment | undefined,
): Promise<OnboardingChain> {
  const { pub, wallet, chainId, deployment, signer } = await openWallet(choice, deploymentFor);
  const problem = signerProblem(choice.kind, chainId, signer, deployment);
  if (problem) throw new SignerRefused(problem);
  return viemChain(pub, wallet, chainId, deployment, signer);
}

function networkProblem(
  kind: SignerChoice["kind"],
  chainId: number,
  deployment: Deployment | undefined,
): string | undefined {
  if (kind === "anvil-dev-key" && chainId !== ANVIL_CHAIN_ID) {
    return "The anvil dev key is only allowed on the local anvil chain (31337).";
  }
  if (!deployment) return `No M3 deployment is known for chain ${chainId}.`;
  return undefined;
}

export type SignerRole = "agent" | "submitter";

/** Which of the two Tier 1 roles this key holds in the deployment, if either (D3). */
export function signerRole(signer: Address, d: Deployment): SignerRole | undefined {
  const s = signer.toLowerCase();
  if (s === d.agent.toLowerCase()) return "agent";
  if (s === d.submitter?.toLowerCase()) return "submitter";
  return undefined;
}

/** Why a signer may not be used, or undefined when it may (T6.1b point 4). */
export function signerProblem(
  kind: SignerChoice["kind"],
  chainId: number,
  signer: Address,
  deployment: Deployment | undefined,
): string | undefined {
  const problem = networkProblem(kind, chainId, deployment);
  if (problem || !deployment) return problem;
  if (signer.toLowerCase() === deployment.owner.toLowerCase()) {
    return "That is the owner key. The console never signs as the owner; use the agent or submitter key.";
  }
  if (!signerRole(signer, deployment)) {
    return "That key is neither the agent nor the submitter of this deployment.";
  }
  return undefined;
}

function viemChain(
  pub: PublicClient,
  wallet: WalletClient,
  chainId: number,
  d: Deployment,
  signer: Address,
): OnboardingChain {
  const read = <T>(address: Address, abi: Abi, functionName: string, args: unknown[] = []) =>
    pub.readContract({ address, abi, functionName, args }) as Promise<T>;

  const write = writer(pub, wallet, chainId, signer);

  return {
    chainId,
    deployment: d,
    signer,
    isVerified: (w) => read<boolean>(d.identityRegistry, identityRegistryAbi, "isVerified", [w]),
    async snapshot(assetId) {
      const r = d.assetRegistry;
      const [
        state,
        tokenOf,
        assetOfToken,
        totalSupply,
        reserve,
        lastSeq,
        valuationTs,
        window,
        metadataHash,
        block,
      ] = await Promise.all([
        read<number>(r, assetRegistryAbi, "stateOf", [assetId]),
        read<Address>(r, assetRegistryAbi, "tokenOf", [assetId]),
        read<Hex>(r, assetRegistryAbi, "assetOfToken", [d.token]),
        read<bigint>(d.token, tokenAbi, "totalSupply"),
        read<bigint>(r, assetRegistryAbi, "reserveOf", [assetId]),
        read<bigint>(r, assetRegistryAbi, "lastSequenceOf", [assetId]),
        read<bigint>(r, assetRegistryAbi, "valuationTsOf", [assetId]),
        read<bigint>(r, assetRegistryAbi, "valuationWindowOf", [assetId]),
        read<Hex>(r, assetRegistryAbi, "metadataHashOf", [assetId]),
        pub.getBlock(),
      ]);
      const src = d.attestationSource;
      const has = await read<boolean>(src, custodianAttestationSourceAbi, "hasAttestation", [
        assetId,
      ]);
      const latest = has
        ? await read<{ seq: bigint; reserve: bigint; valuationTs: bigint }>(
            src,
            custodianAttestationSourceAbi,
            "latest",
            [assetId],
          )
        : { seq: 0n, reserve: 0n, valuationTs: 0n };
      const envelope = await read<Hex>(src, custodianAttestationSourceAbi, "envelopeHashOf", [
        assetId,
      ]);
      return {
        state: Number(state) as AssetStateValue,
        tokenOf,
        assetOfToken,
        totalSupply,
        reserve,
        lastSeq: BigInt(lastSeq),
        valuationTs: BigInt(valuationTs),
        window: BigInt(window),
        sourceSeq: BigInt(latest.seq),
        sourceReserve: BigInt(latest.reserve),
        sourceValuationTs: BigInt(latest.valuationTs),
        sourceEnvelopeHash: envelope,
        metadataHash,
        now: block.timestamp,
      };
    },
    register: (assetId, hash, slug, onSent) =>
      write(d.assetRegistry, assetRegistryAbi, "register", [assetId, hash, slug], onSent),
    submitAttestation: (att, hash, onSent) =>
      write(
        d.attestationSource,
        custodianAttestationSourceAbi,
        "submitAttestation",
        [att, hash],
        onSent,
      ),
    admit: (assetId, intended, onSent) =>
      write(d.assetRegistry, assetRegistryAbi, "admit", [assetId, intended], onSent),
    mint: (to, amount, onSent) => write(d.token, tokenAbi, "mint", [to, amount], onSent),
    freeze: (assetId, reason, onSent) =>
      write(d.assetRegistry, assetRegistryAbi, "freeze", [assetId, reason], onSent),
  };
}
