const { BattleCore } = require("../../dist/node/BattleCore");
const {
    BattleSideType,
    BattleSkillType,
    BattleType,
    BattleUnitType,
    BattleVerifyMode,
    BattleViewEventType,
    BattleWinner,
} = require("../../dist/node/BattleSnapshot");

const unitNames = {
    "atk-knight": "玩家骑士",
    "atk-archer": "玩家弓手",
    "atk-mage": "玩家法师",
    "def-guard": "关卡守卫",
    "def-rogue": "关卡刺客",
    "def-shaman": "关卡萨满",
};

const skillNames = {
    101: "斩击",
    102: "破盾重斩",
    111: "快速射击",
    112: "箭雨",
    121: "火花",
    122: "陨石术",
    201: "守卫打击",
    202: "重击",
    211: "背刺",
    212: "双刃连击",
    221: "暗影箭",
    222: "暗影爆发",
};

const defaultEventDelayMs = {
    [BattleViewEventType.RoundStart]: 300,
    [BattleViewEventType.Action]: 450,
    [BattleViewEventType.Damage]: 250,
    [BattleViewEventType.Heal]: 250,
    [BattleViewEventType.Dead]: 500,
    [BattleViewEventType.RoundEnd]: 300,
};

function createDemoBattleInput() {
    return {
        snapshot: {
            battleId: "demo-battle-001",
            battleType: BattleType.Stage,
            playerId: 10001,
            stageId: 101,
            ruleVersion: 1,
            configVersion: "demo-2026-06-13",
            seed: 1357911,
            maxRound: 8,
            attacker: {
                side: BattleSideType.Attacker,
                units: [
                    createUnit({
                        uid: "atk-knight",
                        templateId: 1001,
                        unitType: BattleUnitType.Hero,
                        pos: 1,
                        maxHp: 780,
                        atk: 155,
                        def: 42,
                        speed: 92,
                        rage: 0,
                        normalSkillId: 101,
                        activeSkillId: 102,
                        activeDamageRate: 16500,
                        activeTargetCount: 1,
                    }),
                    createUnit({
                        uid: "atk-archer",
                        templateId: 1002,
                        unitType: BattleUnitType.Hero,
                        pos: 2,
                        maxHp: 520,
                        atk: 135,
                        def: 26,
                        speed: 124,
                        rage: 500,
                        normalSkillId: 111,
                        activeSkillId: 112,
                        activeDamageRate: 11500,
                        activeTargetCount: 2,
                    }),
                    createUnit({
                        uid: "atk-mage",
                        templateId: 1003,
                        unitType: BattleUnitType.Hero,
                        pos: 3,
                        maxHp: 460,
                        atk: 175,
                        def: 20,
                        speed: 76,
                        rage: 1000,
                        normalSkillId: 121,
                        activeSkillId: 122,
                        activeDamageRate: 14000,
                        activeTargetCount: 2,
                    }),
                ],
            },
            defender: {
                side: BattleSideType.Defender,
                units: [
                    createUnit({
                        uid: "def-guard",
                        templateId: 2001,
                        unitType: BattleUnitType.Monster,
                        pos: 1,
                        maxHp: 720,
                        atk: 126,
                        def: 54,
                        speed: 84,
                        rage: 500,
                        normalSkillId: 201,
                        activeSkillId: 202,
                        activeDamageRate: 15500,
                        activeTargetCount: 1,
                    }),
                    createUnit({
                        uid: "def-rogue",
                        templateId: 2002,
                        unitType: BattleUnitType.Monster,
                        pos: 2,
                        maxHp: 470,
                        atk: 142,
                        def: 22,
                        speed: 112,
                        rage: 0,
                        normalSkillId: 211,
                        activeSkillId: 212,
                        activeDamageRate: 12500,
                        activeTargetCount: 2,
                    }),
                    createUnit({
                        uid: "def-shaman",
                        templateId: 2003,
                        unitType: BattleUnitType.Monster,
                        pos: 3,
                        maxHp: 520,
                        atk: 118,
                        def: 32,
                        speed: 64,
                        rage: 1000,
                        normalSkillId: 221,
                        activeSkillId: 222,
                        activeDamageRate: 13000,
                        activeTargetCount: 2,
                    }),
                ],
            },
        },
        execution: {
            coreVersion: "demo-1.0.0",
            rngName: "xorshift32",
            fixedPointScale: 10000,
            verifyMode: BattleVerifyMode.SimpleReport,
        },
    };
}

function runDemoBattle() {
    const input = createDemoBattleInput();
    const output = BattleCore.runBattle(input);

    return {
        input,
        output,
        viewEvents: BattleCore.buildViewEvents(output),
        clientResult: BattleCore.buildClientResult(output),
    };
}

async function printBattlePlayback(input, output, options = {}) {
    const events = BattleCore.buildViewEvents(output);

    console.log("=== 战斗表现日志 ===");
    console.log(`战斗ID：${input.snapshot.battleId}`);
    console.log(`随机种子：${input.snapshot.seed}`);

    await playBattleEvents(events, options);

    console.log("");
    console.log("=== 战斗结果 ===");
    console.log(`胜利方：${winnerText(output.result.winner)}`);
    console.log(`结束回合：${output.result.round}`);
    console.log(`攻击方总伤害：${output.result.totalDamage}`);
    console.log(`战报哈希：${output.report.reportHash}`);
    console.log(`存活单位：${formatAliveUnits(output.aliveUnits)}`);
}

async function playBattleEvents(events, options = {}) {
    for (const event of events) {
        await printBattleEvent(event);
        // await waitForEvent(event, options);
    }
}

async function printBattleEvent(event) {
    switch (event.type) {
        case BattleViewEventType.RoundStart:
            console.log("");
            console.log(`[第 ${event.round} 回合] 开始`);
            await sleep(300);
            break;
        case BattleViewEventType.Action:
            console.log(`${nameOfUnit(event.actorUid)} 释放 ${nameOfSkill(event.skillId)}`);
            await sleep(500);
            break;
        case BattleViewEventType.Damage:
            console.log(`  -> ${nameOfUnit(event.targetUid)} 受到 ${event.damage} 点伤害，剩余血量=${event.hpAfter}`);
            await sleep(200);
            break;
        case BattleViewEventType.Heal:
            console.log(`  -> ${nameOfUnit(event.targetUid)} 恢复 ${event.heal} 点血量，当前血量=${event.hpAfter}`);
            await sleep(300);
            break;
        case BattleViewEventType.Dead:
            console.log(`  -> ${nameOfUnit(event.targetUid)} 被击败`);
            await sleep(300);
            break;
        case BattleViewEventType.RoundEnd:
            console.log(`[第 ${event.round} 回合] 结束`);
            await sleep(300);
            break;
        default:
            console.log(`[未知事件] ${JSON.stringify(event)}`);
            break;
    }
}

async function waitForEvent(event, options) {
    const delayMs = resolveEventDelayMs(event, options);

    if (delayMs <= 0) {
        return;
    }

    await sleep(delayMs);
}

function resolveEventDelayMs(event, options) {
    if (typeof options.eventDelayMs === "function") {
        return Math.max(0, Math.floor(options.eventDelayMs(event)));
    }

    if (options.eventDelayMs && Object.prototype.hasOwnProperty.call(options.eventDelayMs, event.type)) {
        return Math.max(0, Math.floor(options.eventDelayMs[event.type]));
    }

    const delayScale = typeof options.delayScale === "number" ? options.delayScale : 1;
    const delayMs = defaultEventDelayMs[event.type] || 200;
    return Math.max(0, Math.floor(delayMs * delayScale));
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function createUnit(options) {
    return {
        uid: options.uid,
        templateId: options.templateId,
        unitType: options.unitType,
        pos: options.pos,
        attrs: {
            maxHp: options.maxHp,
            atk: options.atk,
            def: options.def,
            speed: options.speed,
        },
        skills: [
            {
                skillId: options.normalSkillId,
                level: 1,
                skillType: BattleSkillType.Normal,
                params: {
                    damageRate: 10000,
                    targetCount: 1,
                },
            },
            {
                skillId: options.activeSkillId,
                level: 1,
                skillType: BattleSkillType.Active,
                params: {
                    damageRate: options.activeDamageRate,
                    targetCount: options.activeTargetCount,
                },
            },
        ],
        rage: options.rage,
    };
}

function nameOfUnit(uid) {
    return unitNames[uid] || uid || "未知单位";
}

function nameOfSkill(skillId) {
    return skillNames[skillId] || `技能 ${skillId}`;
}

function winnerText(winner) {
    if (winner === BattleWinner.Attacker) {
        return "攻击方";
    }

    if (winner === BattleWinner.Defender) {
        return "防守方";
    }

    return "平局";
}

function formatAliveUnits(aliveUnits) {
    if (!aliveUnits.length) {
        return "无";
    }

    return aliveUnits
        .map((unit) => `${nameOfUnit(unit.uid)}(${unit.hp})`)
        .join(", ");
}

module.exports = {
    createDemoBattleInput,
    formatAliveUnits,
    playBattleEvents,
    printBattleEvent,
    printBattlePlayback,
    runDemoBattle,
    winnerText,
};
