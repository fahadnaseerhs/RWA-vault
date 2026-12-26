// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";

/**
 * @title FalconGoldenVectorsTest
 * @notice S4-14: Foundry reads the frozen Falcon-512 golden vectors that T6 will verify against.
 * @dev Structure only: count, lengths, header bytes and file hash. There is no on-chain Falcon
 *      verifier until T6, so signature verification is S6-04, not this test.
 */
contract FalconGoldenVectorsTest is Test {
    string internal constant DIR = "../packages/pq-core/vectors/project/v1/";

    uint256 internal constant PUBLIC_KEY_BYTES = 897;
    uint256 internal constant PRIVATE_KEY_BYTES = 1281;
    uint256 internal constant SIGNATURE_BYTES = 666;
    /// @dev Header bytes: public key 0x00 + logn, private key 0x50 + logn, padded signature 0x30 + logn.
    bytes1 internal constant PUBLIC_KEY_HEADER = 0x09;
    bytes1 internal constant PRIVATE_KEY_HEADER = 0x59;
    bytes1 internal constant SIGNATURE_HEADER = 0x39;

    function _field(string memory json, uint256 i, string memory name) internal pure returns (bytes memory) {
        string memory key = string.concat(".cases[", vm.toString(i), "].", name);
        return vm.parseBytes(string.concat("0x", vm.parseJsonString(json, key)));
    }

    function _listedHash(string memory name) internal view returns (bytes32) {
        string[] memory lines = vm.split(vm.trim(vm.readFile(string.concat(DIR, "SHA256SUMS"))), "\n");
        for (uint256 i = 0; i < lines.length; i++) {
            string[] memory parts = vm.split(lines[i], "  ");
            if (keccak256(bytes(parts[1])) == keccak256(bytes(name))) {
                return vm.parseBytes32(string.concat("0x", parts[0]));
            }
        }
        revert("file is not in SHA256SUMS");
    }

    function test_FalconFileMatchesItsFrozenHash() public view {
        bytes memory contents = bytes(vm.readFile(string.concat(DIR, "falcon-512.json")));
        assertEq(sha256(contents), _listedHash("falcon-512.json"));
    }

    function test_EveryFalconCaseIsWellFormed() public {
        string memory json = vm.readFile(string.concat(DIR, "falcon-512.json"));
        string memory index = vm.readFile(string.concat(DIR, "index.json"));
        uint256 count = vm.parseJsonUint(json, ".caseCount");

        // index.json lists the Falcon file first.
        assertEq(vm.parseJsonString(index, ".files[0].algorithm"), "falcon-512");
        assertEq(vm.parseJsonUint(index, ".files[0].caseCount"), count);

        uint256 executed;
        uint256 valid;
        while (vm.keyExistsJson(json, string.concat(".cases[", vm.toString(executed), "]"))) {
            bytes memory publicKey = _field(json, executed, "publicKey");
            bytes memory privateKey = _field(json, executed, "privateKey");
            bytes memory signature = _field(json, executed, "signature");
            assertEq(publicKey.length, PUBLIC_KEY_BYTES);
            assertEq(privateKey.length, PRIVATE_KEY_BYTES);
            assertEq(signature.length, SIGNATURE_BYTES);
            assertEq(publicKey[0], PUBLIC_KEY_HEADER);
            assertEq(privateKey[0], PRIVATE_KEY_HEADER);
            assertEq(signature[0], SIGNATURE_HEADER);
            if (vm.parseJsonBool(json, string.concat(".cases[", vm.toString(executed), "].valid"))) valid++;
            executed++;
        }
        assertEq(executed, count);
        // T6 needs both kinds: signatures to accept and signatures to reject.
        assertGt(valid, 0);
        assertLt(valid, count);
        emit log_named_uint("falcon-golden-cases", executed);
    }
}
