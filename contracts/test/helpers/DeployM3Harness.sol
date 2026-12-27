// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.26;

import {DeployM3} from "../../script/DeployM3.s.sol";

/**
 * @notice `DeployM3` with its own deployment file, and a switch in place of `forge script`'s dry run.
 * @dev Tests use this, never `DeployM3` itself: its `run()` would replace the addresses of a real
 *      local deployment in `deployments/31337.json` (DBG-18). A dry run writes no file at all.
 */
contract DeployM3Harness is DeployM3 {
    string internal name;
    bool internal dryRun;

    constructor(string memory name_, bool dryRun_) {
        name = name_;
        dryRun = dryRun_;
    }

    function setDryRun(bool on) external {
        dryRun = on;
    }

    function path(string memory suffix) external view returns (string memory) {
        return _deploymentPath(suffix);
    }

    function _isDryRun() internal view override returns (bool) {
        return dryRun;
    }

    function _deploymentPath(string memory suffix) internal view override returns (string memory) {
        return string.concat(vm.projectRoot(), "/deployments/", name, suffix);
    }
}
