const { BattleCore } = require("../../dist/node/BattleCore");
const { BattleSettleStatus } = require("../../dist/node/BattleSnapshot");
const {
    createDemoBattleInput,
    formatAliveUnits,
    printBattlePlayback,
    winnerText,
} = require("./sample-battle");

async function main() {
    const serverSavedInput = createDemoBattleInput();

    console.log("=== 服务端：开始战斗 ===");
    const startResp = {
        battleId: serverSavedInput.snapshot.battleId,
        snapshot: serverSavedInput.snapshot,
        execution: serverSavedInput.execution,
    };
    console.log(`返回 battleId=${startResp.battleId}，以及 snapshot、execution`);

    console.log("");
    console.log("=== 客户端：本地计算战斗并播放表现 ===");
    const clientOutput = BattleCore.runBattle({
        snapshot: startResp.snapshot,
        execution: startResp.execution,
    });
    await printBattlePlayback(startResp, clientOutput);

    console.log("");
    console.log("=== 客户端：提交结算请求 ===");
    const settleReq = {
        battleId: startResp.battleId,
        clientResult: BattleCore.buildClientResult(clientOutput),
        report: clientOutput.report,
    };
    printSettleRequest(settleReq);

    console.log("");
    console.log("=== 服务端：重新运行 BattleCore 进行校验 ===");
    const serverOutput = BattleCore.runBattle(serverSavedInput);
    const serverClientResult = BattleCore.buildClientResult(serverOutput);
    const verifyPassed = isSameJson(settleReq.clientResult, serverClientResult)
        && settleReq.report.reportHash === serverOutput.report.reportHash;

    const settleResp = {
        battleId: settleReq.battleId,
        status: verifyPassed ? BattleSettleStatus.Settled : BattleSettleStatus.Invalid,
        verifyPassed,
        verifyReason: verifyPassed ? undefined : "客户端结果与服务端复算结果不一致",
        result: serverOutput.result,
        rewards: verifyPassed ? [{ id: 10001, count: 30 }] : [],
        nextStageId: verifyPassed ? 102 : undefined,
        playerVersion: 2,
    };

    console.log(`服务端胜利方：${winnerText(serverOutput.result.winner)}`);
    console.log(`服务端存活单位：${formatAliveUnits(serverOutput.aliveUnits)}`);
    console.log(`服务端战报哈希：${serverOutput.report.reportHash}`);
    console.log("");
    console.log("=== 服务端：返回结算响应 ===");
    printSettleResponse(settleResp);
}

function isSameJson(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function printSettleRequest(req) {
    console.log(`战斗ID：${req.battleId}`);
    console.log(`客户端胜利方：${winnerText(req.clientResult.winner)}`);
    console.log(`结束回合：${req.clientResult.round}`);
    console.log(`攻击方总伤害：${req.clientResult.totalDamage}`);
    console.log(`存活单位：${formatAliveUnits(req.clientResult.aliveUnits || [])}`);
    console.log(`战报哈希：${req.report.reportHash}`);
}

function printSettleResponse(resp) {
    console.log(`战斗ID：${resp.battleId}`);
    console.log(`结算状态：${settleStatusText(resp.status)}`);
    console.log(`校验通过：${resp.verifyPassed ? "是" : "否"}`);

    if (resp.verifyReason) {
        console.log(`校验失败原因：${resp.verifyReason}`);
    }

    console.log(`胜利方：${winnerText(resp.result.winner)}`);
    console.log(`结束回合：${resp.result.round}`);
    console.log(`攻击方总伤害：${resp.result.totalDamage}`);
    console.log(`奖励：${formatRewards(resp.rewards)}`);

    if (resp.nextStageId) {
        console.log(`下一关卡：${resp.nextStageId}`);
    }

    console.log(`玩家数据版本：${resp.playerVersion}`);
}

function settleStatusText(status) {
    if (status === BattleSettleStatus.Settled) {
        return "已结算";
    }

    if (status === BattleSettleStatus.Invalid) {
        return "无效";
    }

    if (status === BattleSettleStatus.Unsettled) {
        return "未结算";
    }

    return status;
}

function formatRewards(rewards) {
    if (!rewards || rewards.length === 0) {
        return "无";
    }

    return rewards
        .map((reward) => `道具${reward.id} x${reward.count}`)
        .join(", ");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
