/**
 * The 2-of-3 owner wallet: a Safe 1.4.1, the same addresses and the same batch as
 * `OwnerBatch.s.sol`. Owners sign typed data, so MetaMask shows them what they sign.
 */
import {
  concatHex,
  encodeFunctionData,
  encodePacked,
  hashTypedData,
  parseAbi,
  parseSignature,
  recoverTypedDataAddress,
  serializeSignature,
  size,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";

export const SAFE_L2: Address = "0x29fcB43b46531BcA003ddC8FCB67FFE91900C762";
export const PROXY_FACTORY: Address = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67";
export const MULTI_SEND_CALL_ONLY: Address = "0x9641d764fc13c8B624c04430C7356C1C7C8102e2";
export const FALLBACK_HANDLER: Address = "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99";
export const SAFE_CONTRACTS = [SAFE_L2, PROXY_FACTORY, MULTI_SEND_CALL_ONLY, FALLBACK_HANDLER];

export const THRESHOLD = 2;
const DELEGATECALL = 1;

export const safeAbi = parseAbi([
  "function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)",
  "function nonce() view returns (uint256)",
  "function getThreshold() view returns (uint256)",
  "function getOwners() view returns (address[])",
  "function getTransactionHash(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, uint256 nonce) view returns (bytes32)",
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool)",
]);
export const factoryAbi = parseAbi([
  "function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address)",
  "event ProxyCreation(address indexed proxy, address singleton)",
]);
const multiSendAbi = parseAbi(["function multiSend(bytes transactions)"]);

export function createSafeData(owners: readonly Address[], salt: bigint): Hex {
  const setup = encodeFunctionData({
    abi: safeAbi,
    functionName: "setup",
    args: [
      [...owners],
      BigInt(THRESHOLD),
      zeroAddress,
      "0x",
      FALLBACK_HANDLER,
      zeroAddress,
      0n,
      zeroAddress,
    ],
  });
  return encodeFunctionData({
    abi: factoryAbi,
    functionName: "createProxyWithNonce",
    args: [SAFE_L2, setup, salt],
  });
}

/** `multiSend(bytes)` for the calls in order: all of them happen, or none. */
export function batchData(calls: readonly { to: Address; data: Hex }[]): Hex {
  const packed = calls.map((c) =>
    encodePacked(
      ["uint8", "address", "uint256", "uint256", "bytes"],
      [0, c.to, 0n, BigInt(size(c.data)), c.data],
    ),
  );
  return encodeFunctionData({
    abi: multiSendAbi,
    functionName: "multiSend",
    args: [concatHex(packed)],
  });
}

export function execData(batch: Hex, signatures: Hex): Hex {
  return encodeFunctionData({
    abi: safeAbi,
    functionName: "execTransaction",
    args: [
      MULTI_SEND_CALL_ONLY,
      0n,
      batch,
      DELEGATECALL,
      0n,
      0n,
      0n,
      zeroAddress,
      zeroAddress,
      signatures,
    ],
  });
}

/** What an owner signs. The chain id is in it, which is why practice runs as 31337 (rule 2). */
export function batchTypedData(chainId: number, safe: Address, batch: Hex, nonce: bigint) {
  return {
    domain: { chainId, verifyingContract: safe },
    types: {
      SafeTx: [
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "data", type: "bytes" },
        { name: "operation", type: "uint8" },
        { name: "safeTxGas", type: "uint256" },
        { name: "baseGas", type: "uint256" },
        { name: "gasPrice", type: "uint256" },
        { name: "gasToken", type: "address" },
        { name: "refundReceiver", type: "address" },
        { name: "nonce", type: "uint256" },
      ],
    },
    primaryType: "SafeTx",
    message: {
      to: MULTI_SEND_CALL_ONLY,
      value: 0n,
      data: batch,
      operation: DELEGATECALL,
      safeTxGas: 0n,
      baseGas: 0n,
      gasPrice: 0n,
      gasToken: zeroAddress,
      refundReceiver: zeroAddress,
      nonce,
    },
  } as const;
}
export type BatchTypedData = ReturnType<typeof batchTypedData>;

export const batchHash = (t: BatchTypedData): Hex => hashTypedData(t);

/** Safe wants v as 27 or 28; some wallets answer 0 or 1. */
export function normalise(signature: Hex): Hex {
  const { r, s, yParity } = parseSignature(signature);
  return serializeSignature({ r, s, yParity });
}

/** The owner who made this signature, or undefined when none of them did. */
export async function signedBy(
  t: BatchTypedData,
  signature: Hex,
  owners: readonly Address[],
): Promise<Address | undefined> {
  const who = await recoverTypedDataAddress({ ...t, signature }).catch(() => undefined);
  return owners.find((o) => o.toLowerCase() === who?.toLowerCase());
}

/** Joins signatures in ascending signer order, as Safe requires. */
export function joinSignatures(all: readonly { owner: Address; signature: Hex }[]): Hex {
  const sorted = [...all].sort((a, b) => (a.owner.toLowerCase() < b.owner.toLowerCase() ? -1 : 1));
  return concatHex(sorted.map((s) => s.signature));
}
