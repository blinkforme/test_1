/**
 * 简化版战斗快照与接口协议
 *
 * 设计目标：
 * 1. 前后端共用一套 BattleCore 算法
 * 2. 结构尽量简单，先满足第一版自动战斗
 * 3. 后续如果玩法变复杂，再逐步扩展字段
 *
 * 推荐流程：
 * 1. 前端请求开始战斗
 * 2. 后端校验阵容和玩法条件
 * 3. 后端返回 battleId + snapshot + execution
 * 4. 前端用 snapshot + execution 本地执行 BattleCore
 * 5. 前端播放表现
 * 6. 前端请求结算，上传客户端结果
 * 7. 后端用同一份 snapshot 再跑一遍 BattleCore
 * 8. 对比通过后发奖、推进关卡
 */

/** 战斗类型。 */
export enum BattleType {
    /** 普通推图。 */
    Stage = "stage",

    /** 竞技场。 */
    Arena = "arena",

    /** Boss 战。 */
    Boss = "boss",
}

/** 阵营。 */
export enum BattleSideType {
    /** 攻击方。 */
    Attacker = "attacker",

    /** 防守方。 */
    Defender = "defender",
}

/** 单位类型。 */
export enum BattleUnitType {
    /** 玩家英雄。 */
    Hero = "hero",

    /** 怪物。 */
    Monster = "monster",
}

/** 技能类型。 */
export enum BattleSkillType {
    /** 普攻。 */
    Normal = "normal",

    /** 主动技能。 */
    Active = "active",

    /** 被动技能。 */
    Passive = "passive",
}

/** 胜负结果。 */
export enum BattleWinner {
    /** 攻击方胜利。 */
    Attacker = "attacker",

    /** 防守方胜利。 */
    Defender = "defender",

    /** 平局。 */
    Draw = "draw",
}

/** 结算状态。 */
export enum BattleSettleStatus {
    /** 未结算。 */
    Unsettled = "unsettled",

    /** 已结算。 */
    Settled = "settled",

    /** 已过期或无效。 */
    Invalid = "invalid",
}

/** 客户端上报校验等级。 */
export enum BattleVerifyMode {
    /** 只校验结果。 */
    ResultOnly = "result_only",

    /** 结果 + 简单事件。 */
    SimpleReport = "simple_report",
}

/** 通用响应结构。 */
export interface ApiResponse<T> {
    /** 0 表示成功，其它值表示失败。 */
    code: number;

    /** 错误信息或提示。 */
    message: string;

    /** 业务数据。 */
    data: T;

    /** 服务器时间。 */
    serverTime: number;
}

/**
 * 开始战斗请求。
 *
 * 前端只传“想怎么打”，后端必须重新校验。
 */
export interface BattleStartReq {
    /** 战斗类型。 */
    battleType: BattleType;

    /** 关卡 id。推图时必传。 */
    stageId?: number;

    /** 对手 id。竞技场时可传。 */
    opponentId?: number;

    /** 使用的编队 id。 */
    teamId?: number;

    /** 本次上阵单位。 */
    formation: BattleFormationUnitReq[];
}

/** 前端上阵单位。 */
export interface BattleFormationUnitReq {
    /** 站位。 */
    pos: number;

    /** 玩家英雄实例 id。 */
    unitId: number;
}

/**
 * 开始战斗响应。
 *
 * 不直接返回结果，只返回“可复算输入”。
 */
export interface BattleStartResp {
    /** 本场战斗唯一 id。 */
    battleId: string;

    /** 战斗快照。 */
    snapshot: BattleSnapshot;

    /** 执行配置。前后端都按这份配置跑 BattleCore。 */
    execution: BattleExecutionConfig;
}

/** 结算请求。 */
export interface BattleSettleReq {
    /** 战斗 id。 */
    battleId: string;

    /**
     * 客户端计算结果。
     *
     * 通常可以直接从 BattleCoreOutput 中提取。
     */
    clientResult: BattleClientResult;

    /**
     * 可选：客户端战斗报告。
     *
     * 第一版可以只上传 reportHash 或少量关键事件。
     */
    report?: BattleSimpleReport;
}

/** 结算响应。 */
export interface BattleSettleResp {
    /** 战斗 id。 */
    battleId: string;

    /** 结算状态。 */
    status: BattleSettleStatus;

    /** 后端校验是否通过。 */
    verifyPassed: boolean;

    /** 校验失败时返回原因。 */
    verifyReason?: string;

    /** 后端最终结果。 */
    result: BattleResult;

    /** 奖励列表。 */
    rewards?: BattleReward[];

    /** 推图胜利后可返回下一关 id。 */
    nextStageId?: number;

    /** 玩家数据版本。 */
    playerVersion: number;
}

/** 断线恢复请求。 */
export interface BattleResumeReq {
    /** 战斗 id。不传时可取最近一场未结算战斗。 */
    battleId?: string;
}

/** 断线恢复响应。 */
export interface BattleResumeResp {
    /** 是否存在可恢复战斗。 */
    hasBattle: boolean;

    /** 战斗 id。 */
    battleId?: string;

    /** 如果未结算，返回快照。 */
    snapshot?: BattleSnapshot;

    /** 如果未结算，返回执行配置。 */
    execution?: BattleExecutionConfig;

    /** 如果已经结算，直接返回结算结果。 */
    settleResult?: BattleSettleResp;
}

/**
 * 战斗执行配置。
 *
 * 这部分不是玩法数据，而是“算法执行条件”。
 * 只要前后端用的是同一份 snapshot 和同一份 execution，
 * 理论上就应该得到同样的结果。
 */
export interface BattleExecutionConfig {
    /** BattleCore 版本号。 */
    coreVersion: string;

    /** 随机数算法名字，例如 xorshift32。 */
    rngName: string;

    /** 固定小数精度，百分比推荐用 10000。 */
    fixedPointScale: number;

    /** 服务端要求的校验等级。 */
    verifyMode: BattleVerifyMode;
}

/**
 * BattleCore 输入。
 *
 * 前端和后端调用共用战斗算法时，都建议统一使用这个结构。
 * 这样 BattleCore 的调用形式可以固定成：
 *
 * `const output = runBattle(input);`
 */
export interface BattleCoreInput {
    /** 本场战斗快照。 */
    snapshot: BattleSnapshot;

    /** 本场战斗执行配置。 */
    execution: BattleExecutionConfig;
}

/**
 * 战斗快照。
 *
 * 它是“这场战斗的所有输入”，不是结果，不是日志。
 */
export interface BattleSnapshot {
    /** 战斗 id。 */
    battleId: string;

    /** 战斗类型。 */
    battleType: BattleType;

    /** 玩家 id。 */
    playerId: number;

    /** 关卡 id。 */
    stageId?: number;

    /** 对手 id。 */
    opponentId?: number;

    /** 战斗规则版本。 */
    ruleVersion: number;

    /** 配置版本。 */
    configVersion: string;

    /** 随机种子。 */
    seed: number;

    /** 最大回合数。 */
    maxRound: number;

    /** 攻击方。 */
    attacker: BattleSideSnapshot;

    /** 防守方。 */
    defender: BattleSideSnapshot;
}

/**
 * BattleCore 输出。
 *
 * 这是前后端执行完一场战斗后得到的统一结果。
 * 前端主要拿它来播表现、做本地结算预览；
 * 后端主要拿它来校验、发奖、推进关卡。
 */
export interface BattleCoreOutput {
    /** 最终战斗结果。 */
    result: BattleResult;

    /** 战斗结束后仍然存活的单位。 */
    aliveUnits: BattleAliveUnit[];

    /**
     * 回合结果。
     *
     * 前端如果要逐帧、逐行动播放，可以直接依赖这个字段。
     * 如果第一版只需要跳过或快速播，也可以先不细用。
     */
    rounds: BattleRoundResult[];

    /** 简化战报。用于结算上报和排查问题。 */
    report: BattleSimpleReport;
}

/** 战斗一方。 */
export interface BattleSideSnapshot {
    /** 阵营。 */
    side: BattleSideType;

    /** 单位列表。 */
    units: BattleUnitSnapshot[];
}

/** 单回合结果。 */
export interface BattleRoundResult {
    /** 回合号，从 1 开始。 */
    round: number;

    /** 本回合按执行顺序产生的行动列表。 */
    actions: BattleActionResult[];
}

/**
 * 单次行动结果。
 *
 * 通常表示一个单位释放一次普攻或主动技能。
 */
export interface BattleActionResult {
    /** 行动者 uid。 */
    actorUid: string;

    /** 使用的技能 id。 */
    skillId: number;

    /** 行动前怒气。 */
    rageBefore?: number;

    /** 行动后怒气。 */
    rageAfter?: number;

    /** 本次行动影响到的目标结果。 */
    targets: BattleActionTargetResult[];
}

/** 单个目标在一次行动中的结算结果。 */
export interface BattleActionTargetResult {
    /** 目标 uid。 */
    targetUid: string;

    /** 伤害值。 */
    damage?: number;

    /** 治疗值。 */
    heal?: number;

    /** 本次行动结算后目标剩余血量。 */
    hpAfter: number;

    /** 本次行动结算后目标是否死亡。 */
    dead?: boolean;
}

/**
 * 战斗单位。
 *
 * 第一版建议只放真正会影响结果的字段。
 */
export interface BattleUnitSnapshot {
    /** 本场唯一单位 id。 */
    uid: string;

    /** 模板 id，例如英雄 id、怪物 id。 */
    templateId: number;

    /** 单位类型。 */
    unitType: BattleUnitType;

    /** 站位。 */
    pos: number;

    /** 最终战斗属性。 */
    attrs: BattleAttrsSnapshot;

    /** 本场实际技能。 */
    skills: BattleSkillSnapshot[];

    /** 开场已有 Buff。可以没有。 */
    buffs?: BattleBuffSnapshot[];

    /** 初始怒气。 */
    rage: number;
}

/**
 * 战斗属性。
 *
 * 第一版先只保留最核心属性。
 * 如果后面有暴击、命中、控制，再继续往这里加。
 */
export interface BattleAttrsSnapshot {
    /** 最大血量。 */
    maxHp: number;

    /** 攻击。 */
    atk: number;

    /** 防御。 */
    def: number;

    /** 速度。 */
    speed: number;
}

/** 技能数据。 */
export interface BattleSkillSnapshot {
    /** 技能 id。 */
    skillId: number;

    /** 技能等级。 */
    level: number;

    /** 技能类型。 */
    skillType: BattleSkillType;

    /**
     * 可选参数。
     *
     * 如果你们技能是纯配置驱动，可以不传，前后端各自查表。
     * 如果担心配置差异，可以把关键数值冻结在这里。
     */
    params?: Record<string, number>;
}

/** Buff 数据。 */
export interface BattleBuffSnapshot {
    /** Buff id。 */
    buffId: number;

    /** Buff 数值。比如加攻比例、灼烧系数。 */
    value?: number;

    /** 持续回合数。 */
    duration: number;

    /** 层数。 */
    stack?: number;
}

/** 客户端计算结果。 */
export interface BattleClientResult {
    /** 胜利方。 */
    winner: BattleWinner;

    /** 结束回合。 */
    round: number;

    /** 总伤害。Boss 战时常用。 */
    totalDamage?: number;

    /** 存活单位。 */
    aliveUnits?: BattleAliveUnit[];
}

/** 后端最终结果。 */
export interface BattleResult {
    /** 胜利方。 */
    winner: BattleWinner;

    /** 结束回合。 */
    round: number;

    /** 总伤害。 */
    totalDamage?: number;
}

/** 存活单位摘要。 */
export interface BattleAliveUnit {
    /** 单位 uid。 */
    uid: string;

    /** 剩余血量。 */
    hp: number;
}

/**
 * 简化版战斗报告。
 *
 * 这版不记录所有细节，只记录关键事件。
 * 已经足够用于排查“前后端为什么算出来不一样”。
 */
export interface BattleSimpleReport {
    /** 整场战斗哈希。 */
    reportHash?: string;

    /** 关键事件列表。 */
    events?: BattleSimpleEvent[];
}

/** 简化事件。 */
export interface BattleSimpleEvent {
    /** 第几回合。 */
    round: number;

    /** 行动者 uid。 */
    actorUid: string;

    /** 使用的技能 id。 */
    skillId: number;

    /** 目标 uid。 */
    targetUid?: string;

    /** 伤害值。 */
    damage?: number;

    /** 治疗值。 */
    heal?: number;

    /** 目标剩余血量。 */
    hpAfter?: number;
}

/** 奖励。 */
export interface BattleReward {
    /** 奖励 id。 */
    id: number;

    /** 奖励数量。 */
    count: number;
}

/**
 * 前端表现事件类型。
 *
 * 这一层不是给战斗结算用的，而是给前端 View 层用的。
 * BattleCore 先产出 rounds/actions，前端再把它们转成表现事件。
 */
export enum BattleViewEventType {
    /** 回合开始。 */
    RoundStart = "round_start",

    /** 单位出手。 */
    Action = "action",

    /** 造成伤害。 */
    Damage = "damage",

    /** 产生治疗。 */
    Heal = "heal",

    /** 单位死亡。 */
    Dead = "dead",

    /** 回合结束。 */
    RoundEnd = "round_end",
}

/**
 * 前端表现事件。
 *
 * 如果你的前端想把“战斗计算”和“动画播放”彻底拆开，
 * 可以把 BattleCoreOutput.rounds 转成这一层事件，再交给 BattlePlayer。
 */
export interface BattleViewEvent {
    /** 事件类型。 */
    type: BattleViewEventType;

    /** 回合号。 */
    round: number;

    /** 行动者 uid。 */
    actorUid?: string;

    /** 目标 uid。 */
    targetUid?: string;

    /** 技能 id。 */
    skillId?: number;

    /** 伤害值。 */
    damage?: number;

    /** 治疗值。 */
    heal?: number;

    /** 当前血量。 */
    hpAfter?: number;
}
