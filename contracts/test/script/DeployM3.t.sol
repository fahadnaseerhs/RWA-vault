// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {DeployM3} from "../../script/DeployM3.s.sol";
import {OwnerBatch} from "../../script/OwnerBatch.s.sol";
import {VerifyWallet} from "../../script/VerifyWallet.s.sol";
import {DeployM3Harness} from "../helpers/DeployM3Harness.sol";
import {KYC_TOPIC} from "../../src/registry/ClaimTopics.sol";
import {CustodianAttestationSource} from "../../src/registry/CustodianAttestationSource.sol";
import {IAssetRegistry} from "../../src/registry/interfaces/IAssetRegistry.sol";
import {IReserveAttestationSource} from "../../src/registry/interfaces/IReserveAttestationSource.sol";

/**
 * @title DeployM3Test
 * @notice T5.1 spec §6: runs the deploy script in-process with anvil-style keys and checks
 *         the wiring again from outside, the smoke path, the squat check and the owner rule.
 */
contract DeployM3Test is Test {
    DeployM3 internal script;

    // Well-known anvil test keys (accounts 0-2 and 4). Local only; never used off anvil.
    uint256 internal constant OWNER_PK = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    uint256 internal constant AGENT_PK = 0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d;
    uint256 internal constant ISSUER_PK = 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a;
    uint256 internal constant SUBMITTER_PK = 0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a;

    function setUp() public {
        vm.chainId(31337);
        vm.warp(1_800_000_000);
        vm.setEnv("M3_OWNER", vm.toString(vm.addr(OWNER_PK)));
        vm.setEnv("M3_OWNER_PK", vm.toString(OWNER_PK));
        vm.setEnv("M3_AGENT", vm.toString(vm.addr(AGENT_PK)));
        vm.setEnv("M3_AGENT_PK", vm.toString(AGENT_PK));
        vm.setEnv("M3_SUBMITTER", vm.toString(vm.addr(SUBMITTER_PK)));
        vm.setEnv("M3_SUBMITTER_PK", vm.toString(SUBMITTER_PK));
        vm.setEnv("M3_KYC_ISSUER_KEY", vm.toString(vm.addr(ISSUER_PK)));
        vm.setEnv("M3_KYC_ISSUER_PK", vm.toString(ISSUER_PK));
        vm.setEnv("M3_ASSET_REF", "gold-lot-001");
        vm.setEnv("M3_TOKEN_NAME", "QORA Gold Lot 001");
        vm.setEnv("M3_TOKEN_SYMBOL", "qXAU-001");
        vm.setEnv("M3_VALUATION_WINDOW", "86400");
        script = new DeployM3Harness("test-deploy", true); // DBG-18: writes no file
    }

    function _config() internal pure returns (DeployM3.Config memory c) {
        c.owner = vm.addr(OWNER_PK);
        c.ownerPk = OWNER_PK;
        c.agent = vm.addr(AGENT_PK);
        c.agentPk = AGENT_PK;
        c.submitter = vm.addr(SUBMITTER_PK);
        c.submitterPk = SUBMITTER_PK;
        c.kycIssuerKey = vm.addr(ISSUER_PK);
        c.kycIssuerPk = ISSUER_PK;
        c.assetRef = "gold-lot-001";
        c.tokenName = "QORA Gold Lot 001";
        c.tokenSymbol = "qXAU-001";
        c.valuationWindow = 86400;
    }

    function test_RunWiresEverything() public {
        DeployM3.Deployment memory d = script.run();
        address owner = vm.addr(OWNER_PK);
        address agent = vm.addr(AGENT_PK);

        // §4 again, from outside.
        assertEq(address(d.token.identityRegistry()), address(d.identityRegistry));
        assertEq(address(d.token.compliance()), address(d.compliance));
        assertEq(d.compliance.getTokenBound(), address(d.token));
        assertTrue(d.compliance.isModuleBound(address(d.assetLiveModule)));
        uint256[] memory topics = d.claimTopicsRegistry.getClaimTopics();
        assertEq(topics.length, 1);
        assertEq(topics[0], KYC_TOPIC);
        assertTrue(d.trustedIssuersRegistry.hasClaimTopic(d.kycIssuer, KYC_TOPIC));
        assertEq(d.assetRegistry.attestationSource(), address(d.attestationSource));
        assertEq(d.assetRegistry.valuationWindowOf(bytes32(0)), 24 hours); // ADR 0018 default
        assertTrue(d.assetRegistry.isAgent(agent) && d.token.isAgent(agent) && d.identityRegistry.isAgent(agent));
        assertTrue(d.identityRegistry.isAgent(address(d.token)));
        address submitter = vm.addr(SUBMITTER_PK);
        assertTrue(d.attestationSource.isSubmitter(submitter));
        assertFalse(d.attestationSource.isSubmitter(agent)); // D3
        assertFalse(
            d.assetRegistry.isAgent(submitter) || d.token.isAgent(submitter) || d.identityRegistry.isAgent(submitter)
        );
        assertEq(d.token.owner(), owner);
        assertFalse(d.token.paused());

        // §3: no asset bound at deploy, so a mint fails closed.
        assertEq(d.assetRegistry.assetOfToken(address(d.token)), bytes32(0));

        // The deployment file is checked against a real anvil run (AC-T5-1), and in
        // test_DryRunLeavesDeploymentFileAlone.
    }

    function test_SmokeOnboardsFixtureLot() public {
        DeployM3.Deployment memory d = script.smoke();
        bytes32 assetId = keccak256("gold-lot-001");
        assertEq(uint8(d.assetRegistry.stateOf(assetId)), uint8(IAssetRegistry.AssetState.LIVE));
        assertEq(d.token.totalSupply(), 999.9e18);
        assertLe(d.token.totalSupply(), d.assetRegistry.reserveOf(assetId));
        assertEq(d.assetRegistry.tokenOf(assetId), address(d.token));
    }

    function test_WiringCheckCatchesSquattedCompliance() public {
        DeployM3.Deployment memory d = script.run();
        address owner = vm.addr(OWNER_PK);
        address squatter = makeAddr("squatter");
        vm.prank(owner);
        d.compliance.unbindToken(address(d.token));
        vm.prank(squatter);
        d.compliance.bindToken(squatter);

        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "compliance.token"));
        script.verifyWiring(d, _config());
    }

    function test_WiringCheckCatchesPausedToken() public {
        DeployM3.Deployment memory d = script.run();
        vm.prank(vm.addr(AGENT_PK));
        d.token.pause();
        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "token.paused"));
        script.verifyWiring(d, _config());
    }

    function test_RejectsEoaOwnerOffAnvil() public {
        vm.chainId(421614);
        vm.expectRevert(abi.encodeWithSelector(DeployM3.OwnerMustBeContract.selector, vm.addr(OWNER_PK)));
        script.run();
    }

    function test_SmokeIsLocalOnly() public {
        vm.chainId(421614);
        vm.expectRevert(DeployM3.SmokeIsLocalOnly.selector);
        script.smoke();
    }

    // ---------------------------------------------------------------- T5.2: separate roles

    /// AC-T5.2-1: every pair of equal roles is refused before anything is deployed.
    function test_RolesMustBeDistinct() public {
        string[4] memory names = ["owner", "agent", "submitter", "kycIssuer"];
        uint256[4] memory pks = [OWNER_PK, AGENT_PK, SUBMITTER_PK, ISSUER_PK];
        uint64 ownerNonce = vm.getNonce(vm.addr(OWNER_PK));
        uint64 agentNonce = vm.getNonce(vm.addr(AGENT_PK));
        for (uint256 i; i < 4; ++i) {
            for (uint256 j = i + 1; j < 4; ++j) {
                DeployM3.Config memory c = _config();
                address same = vm.addr(pks[i]);
                if (j == 1) (c.agent, c.agentPk) = (same, pks[i]);
                if (j == 2) (c.submitter, c.submitterPk) = (same, pks[i]);
                if (j == 3) (c.kycIssuerKey, c.kycIssuerPk) = (same, pks[i]);
                vm.expectRevert(abi.encodeWithSelector(DeployM3.RolesNotDistinct.selector, names[i], names[j], same));
                script.deploy(c);
            }
        }
        DeployM3.Config memory z = _config();
        z.submitter = address(0);
        vm.expectRevert(abi.encodeWithSelector(DeployM3.InvalidSubmitter.selector, address(0)));
        script.deploy(z);
        assertEq(vm.getNonce(vm.addr(OWNER_PK)), ownerNonce);
        assertEq(vm.getNonce(vm.addr(AGENT_PK)), agentNonce);
    }

    /// AC-T5.2-2: adding the agent as a second submitter, or the submitter as an agent, fails the check.
    function test_WiringCheckCatchesMergedRoles() public {
        DeployM3.Deployment memory d = script.run();
        address owner = vm.addr(OWNER_PK);
        vm.prank(owner);
        d.attestationSource.addSubmitter(vm.addr(AGENT_PK));
        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "source.agentIsSubmitter"));
        script.verifyWiring(d, _config());

        d = script.run();
        vm.prank(owner);
        d.token.addAgent(vm.addr(SUBMITTER_PK));
        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "token.submitterIsAgent"));
        script.verifyWiring(d, _config());

        d = script.run();
        vm.prank(owner);
        d.assetRegistry.addAgent(vm.addr(SUBMITTER_PK));
        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "registry.submitterIsAgent"));
        script.verifyWiring(d, _config());

        d = script.run();
        vm.prank(owner);
        d.identityRegistry.addAgent(vm.addr(SUBMITTER_PK));
        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "ir.submitterIsAgent"));
        script.verifyWiring(d, _config());
    }

    /// AC-T5.2-2: a token owned by anyone but the configured owner fails the check.
    function test_WiringCheckCatchesWrongTokenOwner() public {
        DeployM3.Deployment memory d = script.run();
        // The owner is fixed at construction, so another owner is simulated on the getter.
        vm.mockCall(address(d.token), abi.encodeWithSignature("owner()"), abi.encode(makeAddr("other owner")));
        vm.expectRevert(abi.encodeWithSelector(DeployM3.WiringMismatch.selector, "owner.token"));
        script.verifyWiring(d, _config());
    }

    // ---------------------------------------------------------------- DBG-05, DBG-14: the deployment file

    /// DBG-05: a dry run leaves the record of the real deployment alone; a broadcast replaces it.
    function test_DryRunLeavesDeploymentFileAlone() public {
        DeployM3Harness h = new DeployM3Harness("test-dry-run", true);
        vm.writeFile(h.path(".json"), "the real deployment");
        h.run();
        assertEq(vm.readFile(h.path(".json")), "the real deployment", "run()");
        h.smoke();
        assertEq(vm.readFile(h.path(".json")), "the real deployment", "smoke()");

        h.setDryRun(false);
        DeployM3.Deployment memory d = h.run();
        assertEq(vm.parseJsonAddress(vm.readFile(h.path(".json")), ".token"), address(d.token));
        d = h.smoke();
        assertEq(vm.parseJsonAddress(vm.readFile(h.path(".json")), ".token"), address(d.token));
        vm.removeFile(h.path(".json"));
    }

    /// DBG-14, without an RPC: the block of the local chain is recorded.
    function test_DeployBlockWithoutRpcIsBlockNumber() public {
        DeployM3Harness h = new DeployM3Harness("test-deploy-block", false);
        vm.roll(777);
        h.run();
        assertEq(vm.parseJsonUint(vm.readFile(h.path(".json")), ".deployBlock"), 777);
        vm.removeFile(h.path(".json"));
    }

    /// AC-T5.2-3, the submitter's half.
    function test_SubmitterCannotAdmitOrMint() public {
        DeployM3.Deployment memory d = script.run();
        address submitter = vm.addr(SUBMITTER_PK);
        bytes memory notAgent = abi.encodeWithSelector(IAssetRegistry.NotAuthorisedAgent.selector, submitter);
        vm.startPrank(submitter);
        vm.expectRevert(notAgent);
        d.assetRegistry.admit(keccak256("gold-lot-001"), 1);
        vm.expectRevert(notAgent);
        d.token.mint(submitter, 1);
        vm.stopPrank();
    }

    /// AC-T5.2-3, the agent's half.
    function test_AgentCannotSubmit() public {
        DeployM3.Deployment memory d = script.run();
        address agent = vm.addr(AGENT_PK);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(CustodianAttestationSource.NotAuthorisedSubmitter.selector, agent));
        d.attestationSource
            .submitAttestation(
                IReserveAttestationSource.ReserveAttestation(keccak256("gold-lot-001"), 1, 1, uint64(block.timestamp)),
                keccak256("envelope")
            );
    }

    /// AC-T5.2-6: a multisig deployment is finished only after the owner calls were executed.
    function test_OwnerCallsThenComplete() public {
        DeployM3.Config memory c = _config();
        c.ownerPk = 0;
        DeployM3.Deployment memory d = script.deploy(c);
        assertTrue(d.token.paused());

        // The file content parses back to the pending calls, in order.
        DeployM3.OwnerCall[] memory pending = script.pendingOwnerCalls();
        OwnerBatch.Call[] memory calls = new OwnerBatch().parseCalls(script.ownerCallsJson());
        assertGt(pending.length, 0);
        assertEq(calls.length, pending.length);
        for (uint256 i; i < calls.length; ++i) {
            assertEq(calls[i].to, pending[i].to);
            assertEq(calls[i].data, pending[i].data);
        }

        // Before the batch, and with its last call missing, it refuses and leaves the token paused.
        vm.expectPartialRevert(DeployM3.WiringMismatch.selector);
        script.complete(d, c);
        for (uint256 i; i < calls.length; ++i) {
            if (i == calls.length - 1) {
                vm.expectPartialRevert(DeployM3.WiringMismatch.selector);
                script.complete(d, c);
            }
            vm.prank(c.owner);
            (bool ok,) = calls[i].to.call(calls[i].data);
            assertTrue(ok);
        }
        assertTrue(d.token.paused());

        script.complete(d, c);
        assertFalse(d.token.paused());

        uint64 nonce = vm.getNonce(c.agent);
        script.complete(d, c); // again: only re-checks
        assertEq(vm.getNonce(c.agent), nonce);
    }

    // ---------------------------------------------------------------- VerifyWallet (spec §7)

    function _verifyKeys(uint256 walletPk) internal pure returns (VerifyWallet.Keys memory) {
        return VerifyWallet.Keys({walletPk: walletPk, kycIssuerPk: ISSUER_PK, agentPk: AGENT_PK});
    }

    function test_VerifyWalletMakesWalletVerified() public {
        DeployM3.Deployment memory d = script.run();
        (address wallet, uint256 pk) = makeAddrAndKey("fresh-wallet");
        assertFalse(d.identityRegistry.isVerified(wallet));
        new VerifyWallet().verify(wallet, 586, d.identityRegistry, d.kycIssuer, _verifyKeys(pk));
        assertTrue(d.identityRegistry.isVerified(wallet));
        assertEq(d.identityRegistry.investorCountry(wallet), 586);
    }

    function test_VerifyWalletDevnetOnly() public {
        DeployM3.Deployment memory d = script.run();
        (address wallet, uint256 pk) = makeAddrAndKey("fresh-wallet");
        VerifyWallet vw = new VerifyWallet();
        vm.chainId(421614);
        vm.expectRevert(VerifyWallet.VerifyWalletDevnetOnly.selector);
        vw.verify(wallet, 586, d.identityRegistry, d.kycIssuer, _verifyKeys(pk));
        vm.expectRevert(VerifyWallet.VerifyWalletDevnetOnly.selector);
        vw.run(wallet, 586);
    }

    function test_VerifyWalletRejectsWrongWalletKey() public {
        DeployM3.Deployment memory d = script.run();
        address wallet = makeAddr("fresh-wallet");
        (address other, uint256 otherPk) = makeAddrAndKey("other");
        VerifyWallet vw = new VerifyWallet();
        vm.expectRevert(abi.encodeWithSelector(VerifyWallet.KeyMismatch.selector, "wallet", wallet, other));
        vw.verify(wallet, 586, d.identityRegistry, d.kycIssuer, _verifyKeys(otherPk));
    }
}
