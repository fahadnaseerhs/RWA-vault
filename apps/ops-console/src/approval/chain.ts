/**
 * Screen S4's only contact with the chain: what is known about one investor, two signatures
 * and three writes (create the identity, add the claim, register). Nothing else is here (AC-14).
 */
import { identityAbi, identityBytecode, identityRegistryAbi } from "@rwa-vault/types";
import type { Address, Hex, PublicClient } from "viem";
import { openWallet, type Connection, type SignerChoice } from "../onboarding/chain.js";
import type { Deployment } from "../onboarding/deployments.js";
import { ZERO_ADDRESS } from "../onboarding/logic.js";
import {
  ChainRevert,
  SignerRefused,
  readable,
  sendChecked,
  writer,
  type OnSent,
} from "../onboarding/send.js";
import { CLAIM_DATA, ECDSA_SCHEME, KYC_TOPIC, claimHash, keyOf } from "./claim.js";
import { approvalSigner, approvalTypedData, type Approved } from "./consent.js";
import type { ApprovalRequest } from "./request.js";

export type ApprovalRole = "investor" | "officer" | "agent";

export interface ApprovalStatus {
  /** The identity the registry holds for the wallet, or zero. */
  readonly listedIdentity: Address;
  /** `isVerified(wallet)`: the only thing that means "approved". */
  readonly verified: boolean;
  readonly ownedByWallet: boolean;
  /** The identity holds a claim that the KYC issuer confirms. */
  readonly claimHeld: boolean;
}

export interface ApprovalChain {
  readonly chainId: number;
  readonly deployment: Deployment;
  readonly signer: Address;
  readonly role: ApprovalRole;
  status(wallet: Address, identity?: Address): Promise<ApprovalStatus>;
  claimValid(identity: Address, signature: Hex): Promise<boolean>;
  /** The KYC officer approved exactly this wallet, identity and country, on this registry. */
  approvalValid(r: ApprovalRequest): Promise<boolean>;
  createIdentity(onSent?: OnSent): Promise<Address>;
  signClaim(identity: Address): Promise<Hex>;
  signApproval(r: Approved): Promise<Hex>;
  addClaim(identity: Address, signature: Hex, onSent?: OnSent): Promise<Hex>;
  register(wallet: Address, identity: Address, country: number, onSent?: OnSent): Promise<Hex>;
}

/**
 * One wallet, one role (T6.4 rule 5). `isOfficer` is the KYC issuer contract's own answer. Any
 * wallet without a role may ask to be an investor.
 */
export function approvalRole(signer: Address, d: Deployment, isOfficer: boolean): ApprovalRole {
  const is = (who: Address) => signer.toLowerCase() === who.toLowerCase();
  if (is(d.owner)) {
    throw new SignerRefused("That is the owner's wallet. The console never signs as the owner.");
  }
  if (is(d.submitter)) {
    throw new SignerRefused(
      "That is the submitter's wallet. An approval needs the investor, the KYC officer and the agent.",
    );
  }
  if (is(d.agent)) return "agent";
  return isOfficer ? "officer" : "investor";
}

const PURPOSE = { management: 1n, claim: 3n } as const;

/** The KYC issuer contract's own answer. */
const isKycKey = (pub: PublicClient, d: Deployment, who: Address) =>
  pub.readContract({
    address: d.kycIssuer,
    abi: identityAbi,
    functionName: "keyHasPurpose",
    args: [keyOf(who), PURPOSE.claim],
  });

export async function connectApproval(
  choice: SignerChoice,
  deploymentFor: (chainId: number) => Deployment | undefined,
): Promise<ApprovalChain> {
  const c = await openWallet(choice, deploymentFor);
  const isOfficer = await isKycKey(c.pub, c.deployment, c.signer);
  return approvalChain(c, approvalRole(c.signer, c.deployment, isOfficer));
}

function approvalChain(
  { pub, wallet, chainId, deployment: d, signer }: Connection,
  role: ApprovalRole,
): ApprovalChain {
  const write = writer(pub, wallet, chainId, signer);
  const account = wallet.account ?? signer;

  const issuerConfirms = (identity: Address, signature: Hex, data: Hex) =>
    pub.readContract({
      address: d.kycIssuer,
      abi: identityAbi,
      functionName: "isClaimValid",
      args: [identity, KYC_TOPIC, signature, data],
    });

  async function claimHeld(identity: Address): Promise<boolean> {
    const ids = await pub.readContract({
      address: identity,
      abi: identityAbi,
      functionName: "getClaimIdsByTopic",
      args: [KYC_TOPIC],
    });
    for (const id of ids) {
      const [, , issuer, signature, data] = await pub.readContract({
        address: identity,
        abi: identityAbi,
        functionName: "getClaim",
        args: [id],
      });
      if (issuer.toLowerCase() !== d.kycIssuer.toLowerCase()) continue;
      if (await issuerConfirms(identity, signature, data)) return true;
    }
    return false;
  }

  return {
    chainId,
    deployment: d,
    signer,
    role,
    async status(who, identity) {
      const registry = { address: d.identityRegistry, abi: identityRegistryAbi } as const;
      const [listedIdentity, verified, ownedByWallet, held] = await Promise.all([
        pub.readContract({ ...registry, functionName: "identity", args: [who] }),
        pub.readContract({ ...registry, functionName: "isVerified", args: [who] }),
        identity
          ? pub.readContract({
              address: identity,
              abi: identityAbi,
              functionName: "keyHasPurpose",
              args: [keyOf(who), PURPOSE.management],
            })
          : false,
        identity ? claimHeld(identity) : false,
      ]);
      return { listedIdentity, verified, ownedByWallet, claimHeld: held };
    },
    claimValid: (identity, signature) => issuerConfirms(identity, signature, CLAIM_DATA),
    async approvalValid(r) {
      const who = await approvalSigner(chainId, d.identityRegistry, r);
      return !!who && isKycKey(pub, d, who);
    },
    async createIdentity(onSent) {
      const receipt = await sendChecked(
        pub,
        chainId,
        (asking) => {
          asking();
          return wallet.deployContract({
            abi: identityAbi,
            bytecode: identityBytecode,
            args: [signer, false],
            account,
            chain: null,
          });
        },
        onSent,
      );
      const address = receipt.contractAddress;
      if (!address || address === ZERO_ADDRESS) throw new ChainRevert(undefined);
      return address;
    },
    async signClaim(identity) {
      try {
        return await wallet.signMessage({ account, message: { raw: claimHash(identity) } });
      } catch (e) {
        throw readable(e);
      }
    },
    async signApproval(r) {
      try {
        const typed = approvalTypedData(chainId, d.identityRegistry, r);
        return await wallet.signTypedData({ account, ...typed });
      } catch (e) {
        throw readable(e);
      }
    },
    addClaim: (identity, signature, onSent) =>
      write(
        identity,
        identityAbi,
        "addClaim",
        [KYC_TOPIC, ECDSA_SCHEME, d.kycIssuer, signature, CLAIM_DATA, ""],
        onSent,
      ),
    register: (who, identity, country, onSent) =>
      write(
        d.identityRegistry,
        identityRegistryAbi,
        "registerIdentity",
        [who, identity, country],
        onSent,
      ),
  };
}
