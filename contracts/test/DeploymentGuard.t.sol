// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Deploy} from "../script/Deploy.s.sol";

contract DeploymentGuardTest is Test {
    function testRejectsElysiumBeforeBroadcast() public {
        Deploy deployment = new Deploy();
        vm.chainId(99801);
        vm.expectRevert("retired Arena: local fixtures only");
        deployment.run();
        vm.chainId(99901);
        vm.expectRevert("retired Arena: local fixtures only");
        deployment.run();
    }
}
