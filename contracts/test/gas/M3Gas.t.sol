// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {M3System} from "../helpers/M3System.sol";
import {IReserveAttestationSource} from "../../src/registry/interfaces/IReserveAttestationSource.sol";

/**
 * @title M3GasTest
 * @notice T7.2 isolated gas snapshot covering the eight MS1 paths (`Specs/T7` §4).
 * @dev Compiler settings: solc 0.8.26, optimizer = true, optimizer_runs = 200, evm_version = cancun,
 *      one KYC topic, run with `--isolate` so each call is priced as its own transaction.
 *      Always run this file with `--isolate` (`FORGE_SNAPSHOT_CHECK=true` in CI); a bare `forge test`
 *      would overwrite `snapshots/M3Gas.json` with warm non-isolated numbers.
 *      These are local EVM execution costs only; L2 rollup data-posting fees are excluded.
 */
contract M3GasTest is M3System {
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public {
        vm.warp(1_800_000_000);
        _deployM3();
        _onboardInvestor(alice, 586);
        _onboardInvestor(bob, 586);
    }

    function test_Gas_Register() public {
        vm.prank(irAgent);
        assetRegistry.register(ASSET_ID, keccak256("fixture-metadata"), ASSET_REF);
        vm.snapshotGasLastCall("M3Gas", "register");
    }

    function test_Gas_SubmitAttestationFirst() public {
        vm.prank(attSubmitter);
        source.submitAttestation(
            IReserveAttestationSource.ReserveAttestation(ASSET_ID, 999.9e18, 1, uint64(block.timestamp)),
            keccak256("envelope-1")
        );
        vm.snapshotGasLastCall("M3Gas", "submit_attestation_first");
    }

    function test_Gas_AdmitFirst() public {
        vm.prank(irAgent);
        assetRegistry.register(ASSET_ID, keccak256("fixture-metadata"), ASSET_REF);
        vm.prank(govOwner);
        assetRegistry.setTokenFor(ASSET_ID, address(tok));
        vm.prank(attSubmitter);
        source.submitAttestation(
            IReserveAttestationSource.ReserveAttestation(ASSET_ID, 999.9e18, 1, uint64(block.timestamp)),
            keccak256("envelope-1")
        );

        vm.prank(irAgent);
        assetRegistry.admit(ASSET_ID, 999.9e18);
        vm.snapshotGasLastCall("M3Gas", "admit_first");
    }

    function test_Gas_AdmitReattestation() public {
        _onboardAsset(999.9e18);
        vm.prank(attSubmitter);
        source.submitAttestation(
            IReserveAttestationSource.ReserveAttestation(ASSET_ID, 999.9e18, 2, uint64(block.timestamp)),
            keccak256("envelope-2")
        );

        vm.prank(irAgent);
        assetRegistry.admit(ASSET_ID, 0);
        vm.snapshotGasLastCall("M3Gas", "admit_reattestation");
    }

    function test_Gas_MintNewHolder() public {
        _onboardAsset(999.9e18);
        vm.prank(irAgent);
        tok.mint(alice, 100e18);
        vm.snapshotGasLastCall("M3Gas", "mint_new_holder");
    }

    function test_Gas_MintExistingHolder() public {
        _onboardAsset(999.9e18);
        vm.prank(irAgent);
        tok.mint(alice, 100e18);

        vm.prank(irAgent);
        tok.mint(alice, 100e18);
        vm.snapshotGasLastCall("M3Gas", "mint_existing_holder");
    }

    function test_Gas_TransferExistingHolder() public {
        _onboardAsset(999.9e18);
        vm.startPrank(irAgent);
        tok.mint(alice, 100e18);
        tok.mint(bob, 100e18);
        vm.stopPrank();

        vm.prank(alice);
        tok.transfer(bob, 10e18);
        vm.snapshotGasLastCall("M3Gas", "transfer_existing_holder");
    }

    function test_Gas_Freeze() public {
        _onboardAsset(999.9e18);
        vm.prank(irAgent);
        assetRegistry.freeze(ASSET_ID, "custody check");
        vm.snapshotGasLastCall("M3Gas", "freeze");
    }
}
