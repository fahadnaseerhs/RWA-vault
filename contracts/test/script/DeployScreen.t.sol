// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {DeployM3} from "../../script/DeployM3.s.sol";
import {OwnerBatch} from "../../script/OwnerBatch.s.sol";
import {DeployM3Harness} from "../helpers/DeployM3Harness.sol";

/**
 * @title DeployScreenTest
 * @notice T5.4 AC-T5.4-5: the owner calls of the Deploy screen are the script's, byte for byte.
 *         `packages/types/fixtures/owner-calls.json` is written from the screen's own list
 *         (`apps/ops-console/src/deploy/owner-calls.ts`), which is tested against it as well.
 */
contract DeployScreenTest is Test {
    function test_OwnerCallsOfTheScreenAreTheScripts() public {
        string memory json = vm.readFile("../packages/types/fixtures/owner-calls.json");
        DeployM3.Config memory c;
        c.owner = vm.parseJsonAddress(json, ".owner");
        c.agent = vm.parseJsonAddress(json, ".agent");
        c.submitter = vm.parseJsonAddress(json, ".submitter");
        c.kycIssuerKey = vm.parseJsonAddress(json, ".kycIssuerKey");
        c.valuationWindow = uint64(vm.parseJsonUint(json, ".valuationWindow"));
        // Public anvil test keys of the accounts above: their addresses decide the contracts'.
        string memory words = "test test test test test test test test test test test junk";
        c.agentPk = vm.deriveKey(words, 1);
        c.kycIssuerPk = vm.deriveKey(words, 2);
        assertEq(vm.addr(c.agentPk), c.agent);
        assertEq(vm.addr(c.kycIssuerPk), c.kycIssuerKey);
        c.assetRef = "gold-lot-001";
        c.tokenName = "QORA Gold Lot 001";
        c.tokenSymbol = "qXAU-001";

        DeployM3Harness script = new DeployM3Harness("test-deploy-screen", true);
        DeployM3.Deployment memory d = script.deploy(c);
        assertEq(address(d.token), vm.parseJsonAddress(json, ".addresses.token"));

        assertEq(script.ownerCallsJson(), vm.parseJsonString(json, ".calls"));
        OwnerBatch batch = new OwnerBatch();
        assertEq(batch.batchData(batch.parseCalls(script.ownerCallsJson())), vm.parseJsonBytes(json, ".batchData"));
    }
}
