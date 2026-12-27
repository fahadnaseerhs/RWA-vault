---
type: round
tags: [rwa-vault, m3, coder]
task: T7
module: M3
status: active
updated: 2026-12-26
---
# T7 — Coder test output, work order batches 1 to 4 (2026-12-26)

Output of every check in [[Specs/Coder Work Order - M3 remaining tasks|the work order]], run on 2026-12-26 against the uncommitted working tree. The handoff is in [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]].
From the Foundry runs (1 and 10) only the result lines are kept; console logs and call tables are left out. Run 10 used a copy of `contracts/` with identical `src`, `test` and `script`. The repo path is shown as `<repo>`.

## 1. `pnpm contracts:test`: exit 0
```text
No files changed, compilation skipped
Ran 7 tests for test/registry/AssetRegistryInterface.t.sol:AssetRegistryInterfaceTest
[PASS] test_AssetTokenBoundTopicDiffersFromCompliance() (gas: 4251)
[PASS] test_ErrorSelectorsAreDistinct() (gas: 213851)
[PASS] test_MaxValuationWindowIsOneYear() (gas: 3127)
[PASS] test_MockImplementsInterface() (gas: 10423)
[PASS] test_ReserveAttestationLeadsWithAssetId() (gas: 3378)
[PASS] test_ReserveSourceInterfaceIdIsPinned() (gas: 3132)
[PASS] test_UnregisteredIsIndexZero() (gas: 4385)
Suite result: ok. 7 passed; 0 failed; 0 skipped; finished in 13.63ms (11.76ms CPU time)
Ran 9 tests for test/registry/CustodianAttestationSource.t.sol:CustodianAttestationSourceTest
[PASS] test_ConstructorRejectsZeroOwner() (gas: 36434)
[PASS] test_SubmitOnlySubmitter() (gas: 16263)
[PASS] test_SubmitRejections() (gas: 151812)
[PASS] test_SubmitRejectsFutureValuation() (gas: 22554)
[PASS] test_SubmitRejectsRepeatedEnvelope() (gas: 170265)
[PASS] test_SubmitStoresAndEmits() (gas: 142137)
[PASS] test_SubmitThenAdmitGoesLive() (gas: 1703531)
[PASS] test_SubmitterManagement() (gas: 35810)
[PASS] test_ZeroReserveAccepted() (gas: 114417)
Suite result: ok. 9 passed; 0 failed; 0 skipped; finished in 22.98ms (13.80ms CPU time)
Ran 14 tests for test/registry/ClaimTopicsRegistry.t.sol:ClaimTopicsRegistryTest
[PASS] test_AddClaimTopic() (gas: 46077)
[PASS] test_AddDuplicateTopicReverts() (gas: 15707)
[PASS] test_ConstructorEmitsSeedTopic() (gas: 331113)
[PASS] test_ConstructorRejectsZeroOwner() (gas: 36308)
[PASS] test_DeploysSeededWithKycTopic() (gas: 14928)
[PASS] test_KycTopicCannotBeRemovedWhileOthersRemain() (gas: 46492)
[PASS] test_KycTopicIsOne() (gas: 8492)
[PASS] test_OnlyOwnerCanAddTopic() (gas: 11403)
[PASS] test_OnlyOwnerCanRemoveTopic() (gas: 45404)
[PASS] test_OwnerIsTheConstructorArgument() (gas: 10564)
[PASS] test_RemoveClaimTopic() (gas: 35657)
[PASS] test_RemoveUnknownTopicReverts() (gas: 43993)
[PASS] test_RemovingLastTopicReverts() (gas: 21764)
[PASS] test_TopicSetIsBounded() (gas: 124689)
Suite result: ok. 14 passed; 0 failed; 0 skipped; finished in 4.68ms (2.83ms CPU time)
Ran 7 tests for test/registry/ClaimIssuerAdapter.t.sol:ClaimIssuerAdapterTest
[PASS] test_EmptySignatureIsInvalid() (gas: 20216)
[PASS] test_EndToEndWithRealIdentityAndIssuer() (gas: 777696)
[PASS] test_InvalidClaimFromUnregisteredKey() (gas: 25123)
[PASS] test_RevokedClaimIsInvalid() (gas: 75701)
[PASS] test_ValidClaimFromRegisteredKey() (gas: 29889)
[PASS] test_WrongIdentityInvalidatesClaim() (gas: 2180751)
[PASS] test_WrongTopicInvalidatesClaim() (gas: 25138)
Suite result: ok. 7 passed; 0 failed; 0 skipped; finished in 42.54ms (34.46ms CPU time)
Ran 6 tests for test/script/OwnerBatch.t.sol:OwnerBatchTest
[PASS] test_BatchDataIsMultiSendFormat() (gas: 15872)
[PASS] test_CallWithValueIsRefused() (gas: 54249)
[PASS] test_EmptyBatchReverts() (gas: 11060)
[PASS] test_SafeIsToldToDelegatecallMultiSend() (gas: 124045)
[PASS] test_SignaturesAreSortedFromEveryOrder() (gas: 150857)
[PASS] test_TooFewOrMalformedSignaturesRevert() (gas: 24533)
Suite result: ok. 6 passed; 0 failed; 0 skipped; finished in 29.31ms (27.64ms CPU time)
Ran 1 test for test/fork/OwnerBatchFork.t.sol:OwnerBatchForkTest
[SKIP: skipped: M3_FORK_RPC_URL is not set] setUp() (gas: 0)
Suite result: ok. 0 passed; 0 failed; 1 skipped; finished in 4.62ms (0.00ns CPU time)
Ran 7 tests for test/tokens/ERC3643AcceptanceImpl.t.sol:ERC3643AcceptanceImplTest
[PASS] test_FrozenWalletCannotTransfer() (gas: 229032)
[PASS] test_MintToUnverifiedWalletReverts() (gas: 28683)
[PASS] test_PausedTokenBlocksTransfer() (gas: 208299)
[PASS] test_RegistryVerificationMatchesHolders() (gas: 160845)
[PASS] test_TransferToUnverifiedWalletReverts() (gas: 212291)
[PASS] test_VerifiedToVerifiedTransferSucceeds() (gas: 296475)
[PASS] test_VerifiedWalletCanReceiveMint() (gas: 196420)
Suite result: ok. 7 passed; 0 failed; 0 skipped; finished in 72.02ms (30.90ms CPU time)
Ran 36 tests for test/registry/IdentityRegistry.t.sol:IdentityRegistryTest
[PASS] test_AgentManagementNotIdempotent() (gas: 24276)
[PASS] test_BatchRegister() (gas: 4416983)
[PASS] test_ClaimFromUntrustedIssuerUnverified() (gas: 5214682)
[PASS] test_ClaimRemovedFromIdentityUnverified() (gas: 2329712)
[PASS] test_ClaimWithOtherTopicOrIssuerIsUnverified() (gas: 601879)
[PASS] test_ConstructorRejectsZeroOwner() (gas: 145224)
[PASS] test_CountryUpdateDoesNotChangeVerification() (gas: 2612922)
[PASS] test_DeleteIdentityUnverifies() (gas: 2556756)
[PASS] test_IdentityWithoutCodeIsUnverifiedNotRevert() (gas: 77762)
[PASS] test_IssuerClaimKeyRemovedUnverified() (gas: 2616672)
[PASS] test_IssuerRemovedFromRegistryUnverified() (gas: 2593856)
[PASS] test_IssuerTopicsUpdatedWithoutKycUnverified() (gas: 2645203)
[PASS] test_IssuerTrustedForOtherTopicUnverified() (gas: 5339561)
[PASS] test_KycTopicCannotBeRemoved() (gas: 2611691)
[PASS] test_KycTopicIsOne() (gas: 3148)
[PASS] test_MalformedIdentityIsUnverifiedNotRevert() (gas: 121697)
[PASS] test_RegisterTwiceReverts() (gas: 4731405)
[PASS] test_RegisterZeroWalletOrIdentityReverts() (gas: 2214556)
[PASS] test_RegisteredWithoutClaimUnverified() (gas: 2252537)
[PASS] test_RegistryAgentAndOwnerGates() (gas: 2212775)
[PASS] test_RegistrySettersRejectZero() (gas: 14303)
[PASS] test_RevertingIdentityMakesWalletUnverifiedNotRevert() (gas: 131072)
[PASS] test_RevertingIssuerMakesWalletUnverifiedNotRevert() (gas: 2383093)
[PASS] test_RevertingTopicsRegistryMakesWalletUnverifiedNotRevert() (gas: 2631215)
[PASS] test_RevokedClaimUnverified() (gas: 2661628)
[PASS] test_SharedStorageAcrossTwoRegistries() (gas: 3939912)
[PASS] test_StorageBinding() (gas: 35069)
[PASS] test_StorageWritesOnlyFromBoundRegistry() (gas: 2209875)
[PASS] test_TopicsRegistry() (gas: 135097)
[PASS] test_TrustedIssuersCap() (gas: 4609156)
[PASS] test_TrustedIssuersOnlyOwner() (gas: 18639)
[PASS] test_TrustedIssuersRegistry() (gas: 161656)
[PASS] test_UnregisteredWalletUnverified() (gas: 21013)
[PASS] test_UpdateIdentity() (gas: 4782138)
[PASS] test_UpdateIdentityToZeroReverts() (gas: 2566488)
[PASS] test_VerifiedWithValidKycClaim() (gas: 2606822)
Suite result: ok. 36 passed; 0 failed; 0 skipped; finished in 106.10ms (96.25ms CPU time)
Ran 21 tests for test/registry/IdentityRegistryStorage.t.sol:IdentityRegistryStorageTest
[PASS] test_AddDuplicateReverts() (gas: 44519)
[PASS] test_AddIdentityToStorage() (gas: 44845)
[PASS] test_AddZeroIdentityReverts() (gas: 15972)
[PASS] test_AddZeroWalletReverts() (gas: 15993)
[PASS] test_BindDuplicateReverts() (gas: 15855)
[PASS] test_BindIdentityRegistry() (gas: 18483)
[PASS] test_BindZeroReverts() (gas: 11345)
[PASS] test_ConstructorRejectsZeroOwner() (gas: 36694)
[PASS] test_ModifyStoredCountry() (gas: 46703)
[PASS] test_ModifyStoredIdentity() (gas: 555389)
[PASS] test_ModifyUnstoredReverts() (gas: 18007)
[PASS] test_OnlyBoundRegistryCanAdd() (gas: 18089)
[PASS] test_OnlyBoundRegistryCanModify() (gas: 18040)
[PASS] test_OnlyBoundRegistryCanRemove() (gas: 15807)
[PASS] test_OnlyOwnerCanBind() (gas: 12960)
[PASS] test_OnlyOwnerCanUnbind() (gas: 13609)
[PASS] test_OwnerIsConstructorArgument() (gas: 10704)
[PASS] test_RemoveIdentityFromStorage() (gas: 33154)
[PASS] test_RemoveNonExistentReverts() (gas: 18051)
[PASS] test_UnbindIdentityRegistry() (gas: 21928)
[PASS] test_UnbindNotBoundReverts() (gas: 15838)
Suite result: ok. 21 passed; 0 failed; 0 skipped; finished in 7.94ms (5.51ms CPU time)
Ran 2 tests for test/anchoring/FalconGoldenVectors.t.sol:FalconGoldenVectorsTest
[PASS] test_EveryFalconCaseIsWellFormed() (gas: 531850)
[PASS] test_FalconFileMatchesItsFrozenHash() (gas: 91813)
Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 94.30ms (86.85ms CPU time)
Ran 8 tests for test/registry/BypassTest.t.sol:BypassTest
[PASS] test_DirectComplianceHookCallReverts() (gas: 13839)
[PASS] test_DirectMintBeyondReserveReverts() (gas: 553563)
[PASS] test_DirectMintByNonAgentReverts() (gas: 354292)
[PASS] test_DirectMintToUnverifiedReverts() (gas: 370706)
[PASS] test_DirectMintWhenAssetNotLiveReverts() (gas: 587331)
[PASS] test_DirectMintWhenReserveStaleReverts() (gas: 467435)
[PASS] test_DirectTransferToUnverifiedReverts() (gas: 541251)
[PASS] test_DirectTransferWhenAssetFrozenSucceeds() (gas: 623624)
Suite result: ok. 8 passed; 0 failed; 0 skipped; finished in 74.65ms (38.73ms CPU time)
Ran 12 tests for test/registry/CustodianAttestationSourceConformance.t.sol:CustodianAttestationSourceConformanceTest
[PASS] test_AcceptedAttestationEmitsEvent() (gas: 162722)
[PASS] test_AssetsAreIsolated() (gas: 320477)
[PASS] test_HasAttestationIsMonotonic() (gas: 196864)
[PASS] test_InterfaceIsReadOnly() (gas: 3110)
[PASS] test_LatestEchoesKey() (gas: 278761)
[PASS] test_NoFutureValuation() (gas: 165701)
[PASS] test_NonIncreasingSequenceDoesNotTakeEffect() (gas: 174706)
[PASS] test_ReserveUnitIsFineGrams() (gas: 157214)
[PASS] test_SequenceStrictlyIncreasesPerAsset() (gas: 313071)
[PASS] test_UnknownAssetReturnsZeroedStruct() (gas: 173776)
[PASS] test_ViewsNeverRevert(bytes32) (runs: 1000, μ: 15631, ~: 15631)
[PASS] test_ZeroSequenceIsNotAFirstAttestation() (gas: 60824)
Suite result: ok. 12 passed; 0 failed; 0 skipped; finished in 237.87ms (236.04ms CPU time)
Ran 44 tests for test/tokens/Token.t.sol:TokenTest
[PASS] test_AgentFunctionsGated() (gas: 65076)
[PASS] test_BatchFreezeAndForced() (gas: 673149)
[PASS] test_BatchIsAllOrNothing() (gas: 532099)
[PASS] test_BatchLengthMismatchAndCap() (gas: 51313)
[PASS] test_BatchMintAndTransfer() (gas: 643497)
[PASS] test_BurnAllowedWhenAssetFrozen() (gas: 494414)
[PASS] test_BurnReleasesFrozenShortfall() (gas: 559633)
[PASS] test_ComplianceHooksOnlyFromToken() (gas: 15861)
[PASS] test_ComplianceHooksReportEveryMovement() (gas: 1811098)
[PASS] test_ConstructionState() (gas: 3654163)
[PASS] test_ConstructorRejectsZeros() (gas: 1152289)
[PASS] test_ForcedTransferCancelAndDoubleSchedule() (gas: 40636)
[PASS] test_ForcedTransferReleasesFrozenTokens() (gas: 649594)
[PASS] test_ForcedTransferTimelock() (gas: 672507)
[PASS] test_ForcedTransferToUnverifiedReverts() (gas: 536640)
[PASS] test_MintBeyondReserveReverts() (gas: 470924)
[PASS] test_MintNotBlockedByPauseOrFrozenReceiver() (gas: 551394)
[PASS] test_MintOrderComplianceBeforeMint() (gas: 595339)
[PASS] test_MintToUnverifiedReverts() (gas: 367578)
[PASS] test_MintToVerifiedWithinReserve() (gas: 522663)
[PASS] test_MintWhenAssetFrozenReverts() (gas: 469412)
[PASS] test_MintWhenAssetPendingReverts() (gas: 236952)
[PASS] test_MintWhenReserveStaleReverts() (gas: 467599)
[PASS] test_MintWithNoAssetBoundReverts() (gas: 132856)
[PASS] test_OwnerFunctionsGated() (gas: 41924)
[PASS] test_OwnerSetters() (gas: 1017995)
[PASS] test_PartialFreezeBounds() (gas: 537113)
[PASS] test_PauseNoOpsRevert() (gas: 26328)
[PASS] test_RecoveryAddsToFrozenTokensOfNewWallet() (gas: 801654)
[PASS] test_RecoveryGuards() (gas: 697230)
[PASS] test_RecoveryHappyPath() (gas: 838595)
[PASS] test_RecoveryIntoSameWalletReverts() (gas: 556776)
[PASS] test_RecoveryRejectsNewWalletOfOtherIdentity() (gas: 768235)
[PASS] test_SetAddressFrozenEmits() (gas: 43654)
[PASS] test_TransferAboveUnfrozenBalanceReverts() (gas: 651819)
[PASS] test_TransferFromFrozenWalletReverts() (gas: 551916)
[PASS] test_TransferFromUsesSameChecks() (gas: 646032)
[PASS] test_TransferNotCompliantReverts() (gas: 811621)
[PASS] test_TransferToFrozenWalletReverts() (gas: 554183)
[PASS] test_TransferToUnverifiedReverts() (gas: 536785)
[PASS] test_TransferWhenAssetFrozenSucceeds() (gas: 623453)
[PASS] test_TransferWhenPausedReverts() (gas: 530932)
[PASS] test_TransferWhenReserveStaleSucceeds() (gas: 619249)
[PASS] test_UnverifiedSenderCanExitToVerified() (gas: 610431)
Suite result: ok. 44 passed; 0 failed; 0 skipped; finished in 302.72ms (270.11ms CPU time)
Ran 11 tests for test/registry/TrustedIssuersRegistry.t.sol:TrustedIssuersRegistryTest
[PASS] test_AddAlreadyTrustedReverts() (gas: 152337)
[PASS] test_AddEmptyTopicsReverts() (gas: 15788)
[PASS] test_AddTrustedIssuer() (gas: 160167)
[PASS] test_AddZeroIssuerReverts() (gas: 12043)
[PASS] test_ConstructorRejectsZeroOwner() (gas: 36834)
[PASS] test_OnlyOwnerCanAdd() (gas: 14195)
[PASS] test_OwnerIsSet() (gas: 10715)
[PASS] test_RemoveNotTrustedReverts() (gas: 15840)
[PASS] test_RemoveTrustedIssuer() (gas: 124420)
[PASS] test_TwoIssuersSameTopic() (gas: 248456)
[PASS] test_UpdateClaimTopics() (gas: 170496)
Suite result: ok. 11 passed; 0 failed; 0 skipped; finished in 12.00ms (7.95ms CPU time)
Ran 9 tests for test/identity/ClaimIssuerAdapter.t.sol:ClaimIssuerAdapterTest
[PASS] test_ClaimForOtherIdentityIsInvalid() (gas: 4355740)
[PASS] test_ClaimSignedByNonClaimKeyIsInvalid() (gas: 2186018)
[PASS] test_IdentityManagerKeyIsSet() (gas: 2178930)
[PASS] test_IdentityRefusesClaimWithBadSignature() (gas: 2190589)
[PASS] test_RemovedClaimKeyInvalidatesClaim() (gas: 2206095)
[PASS] test_RevokeOnlyManager() (gas: 20220)
[PASS] test_RevokedClaimIsInvalid() (gas: 2232050)
[PASS] test_ValidKycClaimIsValid() (gas: 2220414)
[PASS] test_VendoredVersionIs221() (gas: 2169044)
Suite result: ok. 9 passed; 0 failed; 0 skipped; finished in 57.45ms (44.19ms CPU time)
Ran 17 tests for test/script/DeployM3.t.sol:DeployM3Test
[PASS] test_AgentCannotSubmit() (gas: 12077668)
[PASS] test_DeployBlockWithoutRpcIsBlockNumber() (gas: 26928421)
[PASS] test_DryRunLeavesDeploymentFileAlone() (gas: 68941251)
[PASS] test_OwnerCallsThenComplete() (gas: 15165785)
[PASS] test_RejectsEoaOwnerOffAnvil() (gas: 25053)
[PASS] test_RolesMustBeDistinct() (gas: 114087)
[PASS] test_RunWiresEverything() (gas: 12106253)
[PASS] test_SmokeIsLocalOnly() (gas: 11465)
[PASS] test_SmokeOnboardsFixtureLot() (gas: 15012516)
[PASS] test_SubmitterCannotAdmitOrMint() (gas: 12079444)
[PASS] test_VerifyWalletDevnetOnly() (gas: 13033841)
[PASS] test_VerifyWalletMakesWalletVerified() (gas: 16046077)
[PASS] test_VerifyWalletRejectsWrongWalletKey() (gas: 13034587)
[PASS] test_WiringCheckCatchesMergedRoles() (gas: 48508532)
[PASS] test_WiringCheckCatchesPausedToken() (gas: 12120078)
[PASS] test_WiringCheckCatchesSquattedCompliance() (gas: 12095651)
[PASS] test_WiringCheckCatchesWrongTokenOwner() (gas: 12118163)
Suite result: ok. 17 passed; 0 failed; 0 skipped; finished in 1.11s (1.67s CPU time)
Ran 22 tests for test/compliance/AssetLiveModule.t.sol:AssetLiveModuleTest
[PASS] testFuzz_MintCap(uint256,uint256) (runs: 1000, μ: 302831, ~: 302902)
[PASS] test_BindOnlyByComplianceItself() (gas: 17485)
[PASS] test_ConstructorRejectsZeroRegistry() (gas: 36286)
[PASS] test_DirectModuleCheckWithUnboundComplianceFailsClosed() (gas: 914526)
[PASS] test_HooksRequireBoundCompliance() (gas: 40978)
[PASS] test_Metadata() (gas: 20851)
[PASS] test_MintAllowedAtExactWindow() (gas: 282331)
[PASS] test_MintAllowedWhenLiveWithinReserve() (gas: 273034)
[PASS] test_MintBlockedAfterUnfreezeUntilReattested() (gas: 303060)
[PASS] test_MintBlockedWhenReserveStale() (gas: 269033)
[PASS] test_MintCapBoundaryExact() (gas: 303882)
[PASS] test_MintHugeValueDoesNotOverflow() (gas: 293788)
[PASS] test_MintRefusedWhenFrozen() (gas: 269324)
[PASS] test_MintRefusedWhenPending() (gas: 84435)
[PASS] test_MintRefusedWhenTokenNotBoundToAsset() (gas: 216509)
[PASS] test_MintRefusedWhenUnderReserve() (gas: 308909)
[PASS] test_OwnerCanUnbindSquatterThenTokenBinds() (gas: 940941)
[PASS] test_ShorterPerAssetWindowAppliesToMint() (gas: 290603)
[PASS] test_TransferAllowedWhenReserveStale() (gas: 265716)
[PASS] test_TransfersAndBurnsPassWhenFrozen() (gas: 269857)
[PASS] test_TransfersPassWhenUnderReserveOrUnregistered() (gas: 304219)
[PASS] test_UnbindViaRemoveModule() (gas: 31363)
Suite result: ok. 22 passed; 0 failed; 0 skipped; finished in 1.36s (1.38s CPU time)
Ran 47 tests for test/registry/AssetRegistry.t.sol:AssetRegistryTest
[PASS] testFuzz_Clause2Monotonic(uint64,uint64) (runs: 1000, μ: 274654, ~: 272266)
[PASS] testFuzz_Clause4Boundary(uint64,uint64) (runs: 1000, μ: 234382, ~: 207684)
[PASS] test_AdmitAssetIdMismatchReverts() (gas: 196286)
[PASS] test_AdmitAtExactWindowBoundaryPasses() (gas: 260375)
[PASS] test_AdmitOnFrozenReverts() (gas: 268755)
[PASS] test_AdmitOnlyAgent() (gas: 91743)
[PASS] test_AdmitPendingToLive() (gas: 266203)
[PASS] test_AdmitUnregisteredReverts() (gas: 18062)
[PASS] test_AdmitWithoutAttestationReverts() (gas: 104268)
[PASS] test_AdmitWithoutSourceReverts() (gas: 1495577)
[PASS] test_AgentManagement() (gas: 37377)
[PASS] test_AttestedSupplyRevertsWhenUnbound() (gas: 89157)
[PASS] test_Clause2_ReplayRejected() (gas: 264499)
[PASS] test_Clause2_ZeroSequenceRejectedOnFirstAdmission() (gas: 198438)
[PASS] test_Clause3_ReserveBelowIntendedSupply() (gas: 198647)
[PASS] test_Clause4_FutureTimestampIsNamedNotPanic() (gas: 198747)
[PASS] test_Clause4_PerAssetOverrideWins() (gas: 223175)
[PASS] test_Clause4_StaleByOneSecond() (gas: 201462)
[PASS] test_Clause4_ZeroWindowFailsClosed() (gas: 1620340)
[PASS] test_ConstructorRejectsZeroOwner() (gas: 37720)
[PASS] test_ConstructorSetsOwner() (gas: 10808)
[PASS] test_FreezeAndUnfreeze() (gas: 278129)
[PASS] test_FreezeOnlyAgent_UnfreezeOnlyOwner() (gas: 272383)
[PASS] test_FreezeRequiresLive() (gas: 95504)
[PASS] test_FreezeTwiceReverts() (gas: 266569)
[PASS] test_ReattestAtSupplyDoesNotSignalUnderReserve() (gas: 351145)
[PASS] test_ReattestBelowSupplyAcceptedWithUnderReserve() (gas: 355345)
[PASS] test_ReattestKeepsLive() (gas: 277353)
[PASS] test_ReattestStaleRejectedAndLiveUnchanged() (gas: 271614)
[PASS] test_ReattestWithNoTokenBoundTreatsSupplyAsZero() (gas: 276585)
[PASS] test_RegisterMovesToPending() (gas: 96383)
[PASS] test_RegisterOnlyAgent() (gas: 16282)
[PASS] test_RegisterRejectsEmptyId() (gas: 13756)
[PASS] test_RegisterRejectsEmptyRef() (gas: 15593)
[PASS] test_RegisterRejectsSlugMismatch() (gas: 16390)
[PASS] test_RegisterTwiceReverts() (gas: 88625)
[PASS] test_SetAttestationSourceRejectsUnusable() (gas: 24063)
[PASS] test_SetTokenForBindsBothWays() (gas: 170610)
[PASS] test_SetTokenForOnlyOwner() (gas: 89756)
[PASS] test_SetTokenForRejections() (gas: 224080)
[PASS] test_SettersOnlyOwner() (gas: 25580)
[PASS] test_SourceSwapKeepsLastSeq() (gas: 554043)
[PASS] test_UnboundTokenMapsToZeroAsset() (gas: 17449)
[PASS] test_UnfreezeRequiresFrozen() (gas: 267824)
[PASS] test_UnknownAssetIsUnregistered() (gas: 14510)
[PASS] test_ValuationTsOfRecordsAdmitted() (gas: 277525)
[PASS] test_ValuationWindowBounds() (gas: 55889)
Suite result: ok. 47 passed; 0 failed; 0 skipped; finished in 1.60s (1.65s CPU time)
Ran 14 tests for test/compliance/ModularCompliance.t.sol:ModularComplianceTest
[PASS] test_AddAndRemoveModule() (gas: 99608)
[PASS] test_AddModuleRejections() (gas: 447713)
[PASS] test_AnySingleVetoRefuses() (gas: 172137)
[PASS] test_BindTokenByOwnerOnce() (gas: 41864)
[PASS] test_BindTokenByTokenItself() (gas: 35723)
[PASS] test_BindTokenRefusesStrangerAndZero() (gas: 19702)
[PASS] test_CallModuleFunction() (gas: 132651)
[PASS] test_ConstructorRejectsZeroOwner() (gas: 36758)
[PASS] test_HooksFanOutAndAreTokenOnly() (gas: 370842)
[PASS] test_HooksRefusedWithNoTokenBound() (gas: 11415)
[PASS] test_ModuleCapIs25() (gas: 10155466)
[PASS] test_NoModulesAllowsEverything() (gas: 10976)
[PASS] test_RemoveMiddleModuleKeepsOthers() (gas: 529049)
[PASS] test_UnbindToken() (gas: 35513)
Suite result: ok. 14 passed; 0 failed; 0 skipped; finished in 1.62s (21.76ms CPU time)
Ran 1 test for test/registry/ClaimTopicsRegistryInvariant.t.sol:ClaimTopicsRegistryInvariantTest
[PASS] invariant_TopicSetStaysValid() (runs: 64, calls: 8192, reverts: 0)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 25.71s (25.71s CPU time)
Ran 30 tests for test/registry/OnboardAsset.t.sol:OnboardAssetTest
[PASS] test_DescribeUnknownAdmitErrorSaysReportIt() (gas: 11937)
[PASS] test_DryRunWritesNoOwnerCall() (gas: 7592854)
[PASS] test_HostileSubmitterIsCaught() (gas: 1688898)
[PASS] test_MetadataHashGoldenVector() (gas: 48714)
[PASS] test_OnboardAbortsOnUnverifiedTreasury() (gas: 103839)
[PASS] test_OnboardHappyPathEndsLive() (gas: 691415)
[PASS] test_OnboardIsIdempotent() (gas: 730581)
[PASS] test_OnboardPreflightNamesFailingCondition() (gas: 502417)
[PASS] test_OnboardRefusesFixtureSourceOutsideTest() (gas: 73298)
[PASS] test_OnboardRefusesFrozenAsset() (gas: 713590)
[PASS] test_OnboardRefusesPartialSupply() (gas: 705263)
[PASS] test_OnboardRefusesToMintOnOtherAdmittedSeq() (gas: 501058)
[PASS] test_OnboardRefusesToMintOnOtherAdmittedValuationTs() (gas: 503098)
[PASS] test_OnboardRefusesToMintOnUnsignedAdmission() (gas: 501934)
[PASS] test_OnboardRejectsBadChecksumAddress() (gas: 89862)
[PASS] test_OnboardRejectsReserveTooLow() (gas: 341490)
[PASS] test_OnboardRejectsStaleSequence() (gas: 430383)
[PASS] test_OnboardRejectsSupplyWeightMismatch() (gas: 73138)
[PASS] test_OnboardRejectsTokenMismatch() (gas: 75313)
[PASS] test_OnboardRejectsTwoAttestations() (gas: 73365)
[PASS] test_OnboardRejectsValuationInFuture() (gas: 334406)
[PASS] test_OnboardRejectsValuationStale() (gas: 339891)
[PASS] test_OnboardRejectsVerifiedFileForOtherAssetOrChain() (gas: 119768)
[PASS] test_OnboardResumesAfterAdmitBeforeMint() (gas: 623841)
[PASS] test_OnboardSecondLotNoSolidityEdit() (gas: 31036869)
[PASS] test_OnboardSourceHoldsSameEnvelopeIsSkipped() (gas: 624679)
[PASS] test_OnboardValuationStaleMessageNamesEnvelope() (gas: 363234)
[PASS] test_OnboardWaitsForOwnerMultisig() (gas: 709326)
[PASS] test_OnboardWaitsForSubmitter() (gas: 806823)
[PASS] test_SentenceVectorsMatchShared() (gas: 195555)
Suite result: ok. 30 passed; 0 failed; 0 skipped; finished in 283.13s (769.35ms CPU time)
Ran 4 tests for test/invariant/AttestedSupplyLeReserve.t.sol:AttestedSupplyLeReserveTest
[PASS] invariant_noMintBeyondReserve() (runs: 256, calls: 128000, reverts: 160)
[PASS] invariant_noMintWhileNotLiveOrStale() (runs: 256, calls: 128000, reverts: 160)
[PASS] invariant_supplyLeReserveWithoutDownwardAttestation() (runs: 256, calls: 128000, reverts: 160)
[PASS] test_HandlerNonVacuity() (gas: 460577)
Suite result: ok. 4 passed; 0 failed; 0 skipped; finished in 284.67s (732.21s CPU time)
Ran 22 test suites in 284.75s (600.30s CPU time): 328 tests passed, 0 failed, 1 skipped (329 total tests)
```

## 2. `pnpm contracts:fmt`: exit 0
```text
> rwa-vault@0.0.1 contracts:fmt <repo>
> cd contracts && forge fmt --check
```

## 3. `pnpm abis:check`: exit 0
```text
> rwa-vault@0.0.1 abis:check <repo>
> node scripts/gen-abis.mjs --check

ABIs up to date (9 contracts).
```

## 4. `pnpm test:custodian`: exit 0
```text
> rwa-vault@0.0.1 test:custodian <repo>
> node --test "scripts/custodian/*.test.mjs"

✔ computeFineReserve rounds down, allows zero, fails closed on bad fineness (44.1753ms)
✔ AC-T8-4: slip book detects edits, deletions, reordering, and broken prevHash (450.2807ms)
✔ AC-T8-3: reconcileBookWithChain implements all 4 rows of T8 §6 table (403.5953ms)
✔ rebuildBookFromEvents rebuilds sorted chain and refuses overwrite (230.9941ms)
✔ AC-T8-2 & AC-T8-9: keygen refuses repo path and overwrite, creates 1952/4032 keys outside repo (7670.3105ms)
✔ AC-T8-2, AC-T8-3, AC-T8-4, §7: sign forbids --seq/--reserve, stops on mismatch/tamper, allows zero & low reserve, confirms stdin (60022.7901ms)
✔ AC-T8-6, AC-T8-7, AC-T8-8: attest admit refuses non-LIVE, works without private key, enforces rotation & mismatch check (40214.6996ms)
✔ AC-T8-10: isMain guard matches pathToFileURL on Windows for cli.mjs and attest.mjs (2.4003ms)
✔ DBG-01: book is written before envelope, existing envelope refused, unwritable book leaves no envelope (64322.4265ms)
✔ DBG-02: void refuses a slip already on chain and allows an unposted slip (16570.572ms)
✔ DBG-03 & DBG-13: unknown flags, missing flag values, and undeployed contracts return named errors (51971.3898ms)
✔ DBG-09: book --rebuild starts at deployBlock and chunks eth_getLogs to <= 10M blocks (4940.6782ms)
✔ DBG-15: every command that uses the chain names an unreachable RPC, without its key (31532.7673ms)
✔ AC-T8-11: submit and admit send only with --broadcast (47362.0817ms)
✔ waiting for a receipt polls until it is there, and names a transaction that is not mined (54.4649ms)
✔ AC-T8-12: a void slip on chain stops book and sign until it is acknowledged (42781.2904ms)
✔ Q35: the source and the registry are both checked, before the B/C rows (699.1222ms)
✔ a used seq is refused, and only a reserved number may be filled in (612.8997ms)
✔ a lock is taken over only from a process that is gone, and is named (830.3166ms)
✔ if the number changes while the person reads, the new summary is shown and asked again (18438.4831ms)
✔ a long wait for the lock is not mistaken for an unreachable RPC (11536.1039ms)
✔ AC-SB-1: 20 overlapping signs give 20 different numbers and a readable book (49966.1677ms)
✔ AC-SB-2: a process killed at any point never leads to a reused number (85389.9332ms)
ℹ tests 23
ℹ suites 0
ℹ pass 23
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 284982.5724
```

## 5. `pnpm test:onboard`: exit 0
```text
> rwa-vault@0.0.1 test:onboard <repo>
> node --test scripts/onboard/onboard.test.mjs

✔ test_OnboardRejectsBadAttestationSig (4091.343ms)
✔ test_RejectsEnvelopeWithForeignKey (7111.5656ms)
✔ test_RejectsEnvelopeForOtherChain (5254.6664ms)
✔ test_RejectsEnvelopeForOtherAsset (3551.7997ms)
✔ test_RejectsCustodianKeyNotMatchingItsHash (4297.4077ms)
✔ test_InvalidInputListsEveryIssue (3823.5195ms)
✔ test_MetadataHashGoldenVectorTs (6.8089ms)
✔ test_DryRunSendsNothing (5401.9717ms)
✔ test_BroadcastIsPassedThrough (5403.4276ms)
✔ test_RunExitsNonZeroOnScriptRevert (4776.6202ms)
✔ test_WaitingForOwnerExitsTwo (4129.4486ms)
✔ test_WaitingForSubmitterExitsFive (4958.5324ms)
✔ test_SubmitRunsOnlyTheSubmitEntryPoint (3967.5011ms)
✔ test_UnknownFlagIsRefused (2719.0057ms)
✔ test_RegistryMismatchExitsSix (11007.1274ms)
✔ test_MainGuardMatchesNodeUrls (0.7637ms)
✔ test_NoKeyMaterialCommitted (614.7861ms)
✔ test_FixtureKeyIsDevnetOnly (3481.9749ms)
✔ test_FixtureGeneratorLeavesTrackedFilesAlone (80.0831ms)
✔ test_ScriptUsesSharedRecipesAndSentences (1.8643ms)
✔ test_PartialBroadcastFailureListsReceiptsAndDoesNotSayNothingWasSent (4308.0295ms)
✔ test_SentButUnminedTransactionIsNotReportedAsNothingSent (11082.99ms)
✔ test_PartialBroadcastFailureChecksRegistryWhenLive (8575.362ms)
✔ test_DryRunWaitingForOwnerDoesNotPointToOwnerCallsFile (3838.3262ms)
ℹ tests 24
ℹ suites 0
ℹ pass 24
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 108729.6111
```

## 6. `pnpm --filter @rwa-vault/ops-console test`: exit 0
```text
> @rwa-vault/ops-console@0.0.1 test <repo>\apps\ops-console
> vitest run


 RUN  v2.1.4 <repo>/apps/ops-console

 ✓ src/__tests__/surface.test.ts  (1 test) 87ms
 ✓ src/__tests__/onboarding.test.tsx  (25 tests) 3139ms
   ✓ AC-11: step 1 waits for isVerified > keeps Next disabled while the provider wallet is not verified 1042ms
   ✓ point 3: clause 1 with pq-core WASM (`pnpm pq:wasm`) > accepts the custodian's signature and rejects a tampered envelope 591ms

 Test Files  2 passed (2)
      Tests  26 passed (26)
   Start at  22:57:15
   Duration  56.11s (transform 4.72s, setup 0ms, collect 16.63s, tests 3.23s, environment 61.19s, prepare 4.61s)
```

## 7. `pnpm --filter @rwa-vault/types test`: exit 0
```text
> @rwa-vault/types@0.0.1 test <repo>\packages\types
> node --test dist/__tests__/onboarding.test.js dist/__tests__/parity.test.js dist/__tests__/onboarding-shared.test.js

✔ every shared sentence vector matches the TS sentence table (5.7815ms)
✔ durationText (0.603ms)
✔ the bad-signature sentence is the T6 §3.4 text (0.6507ms)
✔ metadataHash reproduces GOLD_LOT_001_METADATA_HASH (64.6475ms)
✔ parseFixtureAttestation rejects a key carried in the envelope (10.2779ms)
✔ AC-1: the §3.2 gold-lot fixture validates (48.8734ms)
✔ AC-2: attestations is an array; a two-element fixture validates (1.0058ms)
✔ AC-2: an empty or scalar attestations field is rejected (4.4326ms)
✔ AC-3: no field name could hold key material (5.8985ms)
✔ AC-3: a smuggled private key is rejected, not ignored (7.678ms)
✔ amounts must be strings, never JSON numbers, and > 0 (10.0512ms)
✔ formats: addresses, assetId, currency, timestamp (6.1077ms)
✔ a missing field is reported once, and all issues are collected (2.2366ms)
✔ the JSON Schema and the TS validator agree on field names and required-ness (1.2726ms)
✔ B6: an attestation may be inline base64 instead of a path (6.731ms)
✔ B6: an attestation with both path and bytesBase64 is rejected (0.8131ms)
✔ B6: an attestation with neither path nor bytesBase64 is rejected (0.4643ms)
✔ B6: bytesBase64 must be standard base64 (0.3614ms)
✔ A6: __proto__/constructor/prototype keys are rejected and pollute nothing (5.0537ms)
✔ E4: a rejected key-shaped field never has its value echoed (0.8938ms)
✔ B10 (defect): amounts above uint256 max are rejected (0.6398ms)
✔ B13 (defect): a valuationTs far in the future is rejected (0.3909ms)
✔ B15 (defect): the zero address is rejected as providerWallet and token (5.8986ms)
✔ C4 (defect): an attestation path must be relative and stay inside contracts/ (0.6826ms)
✔ Q1: valuationTs after `now` is rejected; exactly `now` is accepted (0.4607ms)
✔ Q2: the uint256 ceiling is exact for every amount field (0.8125ms)
✔ Q3: providerWallet equal to token (any case) is rejected (0.3841ms)
✔ Q4: assetId hyphens are single and inner; length is its own message (6.5554ms)
✔ Q6: invisible-only free text is rejected (ZWSP, NEL, NBSP, BOM) (8.232ms)
✔ Q6 trap 2: the visible-character pattern only works with the u flag (0.8229ms)
✔ Q7: a missing field's path points at the field itself (5.4571ms)
✔ fineness is an integer in parts per 10,000 (0.6134ms)
✔ fixture: intendedSupply == grossWeight x fineness / 10000 (ADR 0020, fine grams) (0.3588ms)
✔ metadataHash fields: eight, in A2 order, each a schema property (0.4435ms)
✔ the schema uses exactly the TS patterns and length caps (0.4487ms)
✔ every case is accepted or rejected identically by TS and the JSON Schema (144.9385ms)
✔ each allow-listed divergence is actually exercised (8.4986ms)
ℹ tests 37
ℹ suites 0
ℹ pass 37
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4732.5048
```

## 8. `pnpm format:check`: exit 1, 12 files, all failing at HEAD too
```text
> rwa-vault@0.0.1 format:check <repo>
> prettier --check "**/*.{ts,tsx,js,json,md,yml,yaml}"

Checking formatting...
[warn] docs/adr/0031-vendor-onchain-id-by-copy-not-submodule.md
[warn] docs/adr/README.md
[warn] docs/deliverables/assign task/ASS REV HA 01.md
[warn] docs/deliverables/assign task/ASS01 FAW.md
[warn] docs/deliverables/assign task/ASS01 HAS.md
[warn] docs/deliverables/poster/source/poster_v3_visual.figma.js
[warn] docs/deliverables/presentation/source/deck2.js
[warn] docs/deliverables/proposal/source/build_proposal.js
[warn] docs/video/QORA_Video_Brief.md
[warn] packages/pq-core/src/__tests__/contract.test.ts
[warn] packages/pq-core/src/native.ts
[warn] packages/pq-core/src/wasm.ts
[warn] Code style issues found in 12 files. Run Prettier with --write to fix.
 ELIFECYCLE  Command failed with exit code 1.
```

## 9. Gas snapshot, `--isolate`: exit 0
```text
No files changed, compilation skipped

Ran 8 tests for test/gas/M3Gas.t.sol:M3GasTest
[PASS] test_Gas_AdmitFirst() (gas: 450323)
[PASS] test_Gas_AdmitReattestation() (gas: 586699)
[PASS] test_Gas_Freeze() (gas: 487480)
[PASS] test_Gas_MintExistingHolder() (gas: 834372)
[PASS] test_Gas_MintNewHolder() (gas: 663524)
[PASS] test_Gas_Register() (gas: 108302)
[PASS] test_Gas_SubmitAttestationFirst() (gas: 153251)
[PASS] test_Gas_TransferExistingHolder() (gas: 1010404)
Suite result: ok. 8 passed; 0 failed; 0 skipped; finished in 24.68ms (29.65ms CPU time)

Ran 1 test suite in 35.36ms (24.68ms CPU time): 8 tests passed, 0 failed, 0 skipped (8 total tests)
```

## 10. `FOUNDRY_PROFILE=ms1 forge test --match-test "^invariant_"`: exit 0
```text
Compiling 4 files with Solc 0.8.26
Compiler run successful!
Ran 1 test for test/registry/ClaimTopicsRegistryInvariant.t.sol:ClaimTopicsRegistryInvariantTest
[PASS] invariant_TopicSetStaysValid() (runs: 10000, calls: 500000, reverts: 0)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 476.88s (476.87s CPU time)
Ran 3 tests for test/invariant/AttestedSupplyLeReserve.t.sol:AttestedSupplyLeReserveTest
[PASS] invariant_noMintBeyondReserve() (runs: 10000, calls: 500000, reverts: 840)
[PASS] invariant_noMintWhileNotLiveOrStale() (runs: 10000, calls: 500000, reverts: 840)
[PASS] invariant_supplyLeReserveWithoutDownwardAttestation() (runs: 10000, calls: 500000, reverts: 840)
Suite result: ok. 3 passed; 0 failed; 0 skipped; finished in 533.21s (1563.92s CPU time)
Ran 2 test suites in 533.23s (1010.09s CPU time): 4 tests passed, 0 failed, 0 skipped (4 total tests)
```

Up: [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
