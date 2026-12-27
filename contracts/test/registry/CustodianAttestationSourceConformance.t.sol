// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {ReserveAttestationSourceConformanceTest} from "./ReserveAttestationSourceConformance.t.sol";
import {CustodianAttestationSource} from "../../src/registry/CustodianAttestationSource.sol";
import {IReserveAttestationSource} from "../../src/registry/interfaces/IReserveAttestationSource.sol";

/**
 * @title CustodianAttestationSourceConformanceTest
 * @notice Runs the T0.7 behaviour contract (C1-C10) against the MS1 source.
 */
contract CustodianAttestationSourceConformanceTest is ReserveAttestationSourceConformanceTest {
    CustodianAttestationSource internal impl;
    address internal submitter = makeAddr("submitter");
    uint256 internal envelopes;

    function deploySource() internal override returns (IReserveAttestationSource) {
        impl = new CustodianAttestationSource(address(this));
        impl.addSubmitter(submitter);
        return impl;
    }

    /// @dev Every offer carries its own envelope hash, so a refusal is never about a reused one.
    function _attest(bytes32 assetId, uint256 reserve, uint64 seq, uint64 valuationTs)
        internal
        override
        returns (bool)
    {
        bytes32 envelopeHash = keccak256(abi.encode("envelope", ++envelopes));
        vm.prank(submitter);
        impl.submitAttestation(
            IReserveAttestationSource.ReserveAttestation(assetId, reserve, seq, valuationTs), envelopeHash
        );
        return true;
    }
}
