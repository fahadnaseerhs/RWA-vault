// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";

/// @dev The parts of Safe 1.4.1 used here (github.com/safe-global/safe-smart-account, v1.4.1).
interface ISafe {
    function setup(
        address[] calldata owners,
        uint256 threshold,
        address to,
        bytes calldata data,
        address fallbackHandler,
        address paymentToken,
        uint256 payment,
        address payable paymentReceiver
    ) external;
    function nonce() external view returns (uint256);
    function getTransactionHash(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address refundReceiver,
        uint256 nonce
    ) external view returns (bytes32);
    function execTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes calldata signatures
    ) external payable returns (bool);
}

interface ISafeProxyFactory {
    function createProxyWithNonce(address singleton, bytes calldata initializer, uint256 saltNonce)
        external
        returns (address);
}

/**
 * @title OwnerBatch
 * @notice T5.2: the owner multisig (ADR 0015) as a Safe 1.4.1 2-of-3, by script only.
 *         {createSafe} makes the Safe, {hash} prints what each owner signs, {execute} sends the
 *         pending owner calls of `deployments/<chainid>.owner-calls.json` as one transaction.
 * @dev The calls run through `MultiSendCallOnly` by delegatecall, so either all of them happen
 *      or none. This script never reads an owner's private key: each owner signs the printed
 *      hash on their own machine with `cast wallet sign --no-hash <hash>`.
 */
contract OwnerBatch is Script {
    // Canonical Safe 1.4.1 addresses (github.com/safe-global/safe-deployments).
    address public constant SAFE_L2 = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address public constant PROXY_FACTORY = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address public constant MULTI_SEND_CALL_ONLY = 0x9641d764fc13c8B624c04430C7356C1C7C8102e2;
    address public constant FALLBACK_HANDLER = 0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99;

    uint8 internal constant DELEGATECALL = 1;
    uint256 internal constant THRESHOLD = 2;

    struct Call {
        address to;
        bytes data;
    }

    error SafeContractsMissing(address expected);
    error NoOwnerCalls();
    error TooFewSignatures(uint256 got, uint256 needed);
    error BadSignatureLength(uint256 length);
    error OwnerCallHasValue(uint256 index);

    /// @notice Creates the 2-of-3 Safe for `owners`; use the printed address as `M3_OWNER`.
    /// @dev Paid by `M3_AGENT_PK`; paying gives no power over the Safe.
    function createSafe(address[3] calldata owners, uint256 saltNonce) external returns (address safe) {
        vm.startBroadcast(vm.envUint("M3_AGENT_PK"));
        safe = create(owners, saltNonce);
        vm.stopBroadcast();
        console2.log("SAFE (2 of 3), use as M3_OWNER:", safe);
    }

    /// @notice {createSafe} without the environment and the broadcast.
    function create(address[3] memory owners, uint256 saltNonce) public returns (address) {
        if (PROXY_FACTORY.code.length == 0) revert SafeContractsMissing(PROXY_FACTORY);
        if (SAFE_L2.code.length == 0) revert SafeContractsMissing(SAFE_L2);
        address[] memory o = new address[](3);
        for (uint256 i; i < 3; ++i) {
            o[i] = owners[i];
        }
        bytes memory init = abi.encodeCall(
            ISafe.setup, (o, THRESHOLD, address(0), "", FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        return ISafeProxyFactory(PROXY_FACTORY).createProxyWithNonce(SAFE_L2, init, saltNonce);
    }

    /// @notice Prints every pending call and the hash the owners sign. Sends nothing.
    function hash() external view returns (bytes32 h) {
        Call[] memory calls = readCalls();
        for (uint256 i; i < calls.length; ++i) {
            console2.log("to / data:", calls[i].to);
            console2.logBytes(calls[i].data);
        }
        h = hashOf(vm.envAddress("M3_OWNER"), batchData(calls));
        console2.log("Each owner signs this hash (cast wallet sign --no-hash):");
        console2.logBytes32(h);
    }

    /// @notice Sends the batch with `M3_OWNER_SIGNATURES`, comma-separated 65-byte signatures in any order.
    function execute() external {
        address safe = vm.envAddress("M3_OWNER");
        bytes memory data = batchData(readCalls());
        bytes memory sigs = sortSignatures(hashOf(safe, data), vm.envBytes("M3_OWNER_SIGNATURES", ","));
        vm.broadcast(vm.envUint("M3_AGENT_PK"));
        send(safe, data, sigs);
        console2.log("OWNER BATCH EXECUTED");
    }

    /// @notice Executes the batch on `safe`; the Safe itself checks the signatures.
    function send(address safe, bytes memory data, bytes memory sigs) public returns (bool) {
        return ISafe(safe)
            .execTransaction(
                MULTI_SEND_CALL_ONLY, 0, data, DELEGATECALL, 0, 0, 0, address(0), payable(address(0)), sigs
            );
    }

    /// @notice The Safe transaction hash for the next nonce.
    function hashOf(address safe, bytes memory data) public view returns (bytes32) {
        return ISafe(safe)
            .getTransactionHash(
                MULTI_SEND_CALL_ONLY, 0, data, DELEGATECALL, 0, 0, 0, address(0), address(0), ISafe(safe).nonce()
            );
    }

    /// @notice The `multiSend(bytes)` calldata for `calls`, in order.
    function batchData(Call[] memory calls) public pure returns (bytes memory) {
        if (calls.length == 0) revert NoOwnerCalls();
        bytes memory b;
        for (uint256 i; i < calls.length; ++i) {
            b = abi.encodePacked(b, uint8(0), calls[i].to, uint256(0), calls[i].data.length, calls[i].data);
        }
        return abi.encodeWithSignature("multiSend(bytes)", b);
    }

    /// @notice Joins signatures in ascending signer order, as Safe requires.
    function sortSignatures(bytes32 h, bytes[] memory sigs) public pure returns (bytes memory joined) {
        if (sigs.length < THRESHOLD) revert TooFewSignatures(sigs.length, THRESHOLD);
        address[] memory who = new address[](sigs.length);
        for (uint256 i; i < sigs.length; ++i) {
            who[i] = _signer(h, sigs[i]);
            for (uint256 j = i; j > 0 && who[j] < who[j - 1]; --j) {
                (who[j], who[j - 1]) = (who[j - 1], who[j]);
                (sigs[j], sigs[j - 1]) = (sigs[j - 1], sigs[j]);
            }
        }
        for (uint256 i; i < sigs.length; ++i) {
            joined = bytes.concat(joined, sigs[i]);
        }
    }

    /// @notice Reads `deployments/<chainid>.owner-calls.json`.
    function readCalls() public view returns (Call[] memory calls) {
        return parseCalls(
            vm.readFile(
                string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".owner-calls.json")
            )
        );
    }

    function parseCalls(string memory json) public view returns (Call[] memory calls) {
        uint256 n;
        while (vm.keyExistsJson(json, _at(n, ""))) ++n;
        calls = new Call[](n);
        for (uint256 i; i < n; ++i) {
            if (vm.parseJsonUint(json, _at(i, ".value")) != 0) revert OwnerCallHasValue(i);
            calls[i] = Call(vm.parseJsonAddress(json, _at(i, ".to")), vm.parseJsonBytes(json, _at(i, ".data")));
        }
    }

    function _at(uint256 i, string memory field) internal pure returns (string memory) {
        return string.concat("[", vm.toString(i), "]", field);
    }

    function _signer(bytes32 h, bytes memory sig) internal pure returns (address) {
        if (sig.length != 65) revert BadSignatureLength(sig.length);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(sig, 32))
            s := mload(add(sig, 64))
            v := byte(0, mload(add(sig, 96)))
        }
        return ecrecover(h, v, r, s);
    }
}
