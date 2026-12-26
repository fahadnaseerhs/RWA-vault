// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {M3System} from "../helpers/M3System.sol";
import {IIdentity} from "../../src/vendor/onchain-id/interface/IIdentity.sol";
import {IClaimIssuer} from "../../src/vendor/onchain-id/interface/IClaimIssuer.sol";

/**
 * @title InvestorApprovalTest
 * @notice T5.3a §1: the four calls that screen S4 sends, in its order and from its wallets.
 */
contract InvestorApprovalTest is M3System {
    address internal investor = makeAddr("investor");

    function setUp() public {
        vm.warp(1_800_000_000);
        _deployM3();
        _onboardAsset(999.9e18);
    }

    /// The page and the contracts must agree on every byte: the vector is made by the page's code.
    function test_ClaimVectorOfTheScreenIsAccepted() public {
        string memory v = vm.readFile("../packages/types/fixtures/kyc-claim.json");
        IIdentity id = IIdentity(vm.parseJsonAddress(v, ".identity"));
        bytes memory data = vm.parseJsonBytes(v, ".data");
        bytes memory sig = vm.parseJsonBytes(v, ".signature");
        IClaimIssuer officer = _newClaimIssuer(issuerManager, vm.parseJsonAddress(v, ".officer"));

        assertEq(vm.parseJsonUint(v, ".topic"), KYC);
        assertEq(keccak256(abi.encode(address(id), KYC, data)), vm.parseJsonBytes32(v, ".claimHash"));
        assertTrue(officer.isClaimValid(id, KYC, sig, data));
        assertFalse(kycIssuer.isClaimValid(id, KYC, sig, data), "another issuer accepted it");
        assertFalse(officer.isClaimValid(IIdentity(investor), KYC, sig, data), "it moved to another identity");
    }

    /// AC-T5.3a-1
    function test_ApprovedInvestorCanReceiveAMint() public {
        IIdentity id = _newIdentity(investor);
        bytes memory data = abi.encode("SIMULATED kyc", KYC);
        bytes memory sig = _signKycClaim(issuerSignerPk, id, data);
        vm.prank(investor);
        id.addClaim(KYC, ECDSA_SCHEME, address(kycIssuer), sig, data, "");
        assertFalse(ir.isVerified(investor), "verified before the agent registered it");

        vm.prank(irAgent);
        ir.registerIdentity(investor, id, 586);
        assertTrue(ir.isVerified(investor));

        vm.prank(irAgent);
        tok.mint(investor, 1e18);
        assertEq(tok.balanceOf(investor), 1e18);
    }

    /// AC-T5.3a-2
    function testFuzz_ClaimByAnyOtherKeyNeverVerifies(uint256 pk) public {
        pk = boundPrivateKey(pk);
        vm.assume(pk != issuerSignerPk);
        IIdentity id = _newIdentity(investor);
        bytes memory data = abi.encode("SIMULATED kyc", KYC);
        bytes memory sig = _signKycClaim(pk, id, data);
        vm.prank(investor);
        vm.expectRevert("invalid claim");
        id.addClaim(KYC, ECDSA_SCHEME, address(kycIssuer), sig, data, "");

        vm.prank(irAgent);
        ir.registerIdentity(investor, id, 586);
        assertFalse(ir.isVerified(investor));
    }
}
