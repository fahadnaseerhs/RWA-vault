// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {DeployM3} from "../../script/DeployM3.s.sol";
import {OwnerBatch} from "../../script/OwnerBatch.s.sol";

/**
 * @title OwnerBatchForkTest
 * @notice AC-T5.2-7: a real Safe 1.4.1 2-of-3 on a local fork of Arbitrum Sepolia executes the
 *         owner calls of `DeployM3`. Nothing is sent to the network. Skipped unless
 *         `M3_FORK_RPC_URL` is set, so the normal test run needs no internet.
 */
contract OwnerBatchForkTest is Test {
    DeployM3 internal deployer;
    OwnerBatch internal batch;
    address internal safe;
    uint256[3] internal pks;

    function setUp() public {
        string memory rpc = vm.envOr("M3_FORK_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true, "M3_FORK_RPC_URL is not set");
        vm.createSelectFork(rpc);
        deployer = new DeployM3();
        batch = new OwnerBatch();
        address[3] memory owners;
        for (uint256 i; i < 3; ++i) {
            (owners[i], pks[i]) = makeAddrAndKey(string.concat("signer", vm.toString(i)));
        }
        safe = batch.create(owners, 1);
    }

    function test_SafeExecutesOwnerCalls() public {
        DeployM3.Config memory c;
        c.owner = safe;
        (c.agent, c.agentPk) = makeAddrAndKey("fork agent");
        c.submitter = makeAddr("fork submitter");
        (c.kycIssuerKey, c.kycIssuerPk) = makeAddrAndKey("fork issuer");
        c.assetRef = "gold-lot-001";
        c.tokenName = "QORA Gold Lot 001";
        c.tokenSymbol = "qXAU-001";
        c.valuationWindow = 86400;
        DeployM3.Deployment memory d = deployer.deploy(c);

        bytes memory data = batch.batchData(batch.parseCalls(deployer.ownerCallsJson()));
        bytes32 h = batch.hashOf(safe, data);
        bytes[] memory one = new bytes[](1);
        one[0] = _sign(pks[0], h);
        vm.expectRevert(abi.encodeWithSelector(OwnerBatch.TooFewSignatures.selector, 1, 2));
        batch.sortSignatures(h, one);
        vm.expectRevert(bytes("GS020")); // the Safe itself refuses one signature
        batch.send(safe, data, one[0]);

        bytes[] memory two = new bytes[](2);
        (two[0], two[1]) = (_sign(pks[2], h), _sign(pks[0], h));
        batch.send(safe, data, batch.sortSignatures(h, two));
        deployer.complete(d, c);
        assertFalse(d.token.paused());
        assertEq(d.token.owner(), safe);
    }

    function _sign(uint256 pk, bytes32 h) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, h);
        return abi.encodePacked(r, s, v);
    }
}
