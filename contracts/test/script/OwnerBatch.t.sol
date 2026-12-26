// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {OwnerBatch} from "../../script/OwnerBatch.s.sol";

/// @notice Stands in for a Safe: hashes and records exactly what it is given (test only).
contract RecordingSafe {
    uint256 public constant nonce = 7;

    address public to;
    uint256 public value;
    bytes public data;
    uint8 public operation;
    bytes public signatures;

    function getTransactionHash(
        address to_,
        uint256 value_,
        bytes calldata data_,
        uint8 operation_,
        uint256,
        uint256,
        uint256,
        address,
        address,
        uint256 nonce_
    ) external pure returns (bytes32) {
        return keccak256(abi.encode(to_, value_, data_, operation_, nonce_));
    }

    function execTransaction(
        address to_,
        uint256 value_,
        bytes calldata data_,
        uint8 operation_,
        uint256,
        uint256,
        uint256,
        address,
        address payable,
        bytes calldata signatures_
    ) external payable returns (bool) {
        (to, value, data, operation, signatures) = (to_, value_, data_, operation_, signatures_);
        return true;
    }
}

/**
 * @title OwnerBatchTest
 * @notice T5.2: the multisig batch without a fork, so CI always runs it. `OwnerBatchForkTest`
 *         runs the same batch through a real Safe when an RPC is given.
 */
contract OwnerBatchTest is Test {
    uint8 internal constant SAFE_DELEGATECALL = 1; // Safe's Enum.Operation

    OwnerBatch internal batch;
    RecordingSafe internal safe;

    function setUp() public {
        batch = new OwnerBatch();
        safe = new RecordingSafe();
    }

    /// Byte for byte the MultiSend format: operation (0 = CALL), to, value, length, data.
    function test_BatchDataIsMultiSendFormat() public view {
        OwnerBatch.Call[] memory calls = new OwnerBatch.Call[](2);
        calls[0] = OwnerBatch.Call(address(0x1111111111111111111111111111111111111111), hex"aabbcc");
        calls[1] = OwnerBatch.Call(address(0x2222222222222222222222222222222222222222), hex"dd");
        bytes memory packed = bytes.concat(
            hex"00",
            hex"1111111111111111111111111111111111111111",
            hex"0000000000000000000000000000000000000000000000000000000000000000",
            hex"0000000000000000000000000000000000000000000000000000000000000003",
            hex"aabbcc"
        );
        packed = bytes.concat(
            packed,
            hex"00",
            hex"2222222222222222222222222222222222222222",
            hex"0000000000000000000000000000000000000000000000000000000000000000",
            hex"0000000000000000000000000000000000000000000000000000000000000001",
            hex"dd"
        );
        // 0x8d80ff0a is multiSend(bytes).
        assertEq(batch.batchData(calls), abi.encodeWithSelector(bytes4(0x8d80ff0a), packed));
    }

    function test_EmptyBatchReverts() public {
        vm.expectRevert(OwnerBatch.NoOwnerCalls.selector);
        batch.batchData(new OwnerBatch.Call[](0));
    }

    /// The Safe must DELEGATECALL MultiSend, or the calls would not come from the Safe; and the
    /// owners must have signed that same operation.
    function test_SafeIsToldToDelegatecallMultiSend() public {
        address multiSend = batch.MULTI_SEND_CALL_ONLY();
        assertEq(
            batch.hashOf(address(safe), hex"1234"),
            keccak256(abi.encode(multiSend, uint256(0), hex"1234", SAFE_DELEGATECALL, uint256(7)))
        );
        assertTrue(batch.send(address(safe), hex"1234", hex"5678"));
        assertEq(safe.to(), multiSend);
        assertEq(safe.value(), 0);
        assertEq(safe.data(), hex"1234");
        assertEq(safe.operation(), SAFE_DELEGATECALL);
        assertEq(safe.signatures(), hex"5678");
    }

    /// Safe refuses signatures that are not in ascending signer order; any input order is accepted here.
    function test_SignaturesAreSortedFromEveryOrder() public view {
        bytes32 h = keccak256("batch");
        // Signer addresses, ascending: key 2 (0x2B5A…), key 3 (0x6813…), key 1 (0x7E5F…).
        assertTrue(vm.addr(2) < vm.addr(3) && vm.addr(3) < vm.addr(1));
        bytes memory expected = bytes.concat(_sign(2, h), _sign(3, h), _sign(1, h));
        uint8[3][6] memory orders = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
        for (uint256 i; i < orders.length; ++i) {
            bytes[] memory sigs = new bytes[](3);
            for (uint256 j; j < 3; ++j) {
                sigs[j] = _sign(orders[i][j], h);
            }
            assertEq(batch.sortSignatures(h, sigs), expected);
        }
    }

    function test_TooFewOrMalformedSignaturesRevert() public {
        bytes32 h = keccak256("batch");
        bytes[] memory one = new bytes[](1);
        one[0] = _sign(1, h);
        vm.expectRevert(abi.encodeWithSelector(OwnerBatch.TooFewSignatures.selector, 1, 2));
        batch.sortSignatures(h, one);

        bytes[] memory short = new bytes[](2);
        (short[0], short[1]) = (_sign(1, h), hex"1234");
        vm.expectRevert(abi.encodeWithSelector(OwnerBatch.BadSignatureLength.selector, 2));
        batch.sortSignatures(h, short);
    }

    /// The batch always sends value 0, so a call that asks for value must not be dropped silently.
    function test_CallWithValueIsRefused() public {
        string memory first = '[{"to":"0x1111111111111111111111111111111111111111","value":"0","data":"0xaabbcc"},';
        string memory to2 = '{"to":"0x2222222222222222222222222222222222222222","value":"';
        OwnerBatch.Call[] memory calls = batch.parseCalls(string.concat(first, to2, '0","data":"0xdd"}]'));
        assertEq(calls.length, 2);
        assertEq(calls[1].to, address(0x2222222222222222222222222222222222222222));
        assertEq(calls[1].data, hex"dd");

        vm.expectRevert(abi.encodeWithSelector(OwnerBatch.OwnerCallHasValue.selector, 1));
        batch.parseCalls(string.concat(first, to2, '1","data":"0xdd"}]'));
    }

    function _sign(uint256 pk, bytes32 h) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, h);
        return abi.encodePacked(r, s, v);
    }
}
