import {
    BattleActionResult,
    BattleActionTargetResult,
    BattleAliveUnit,
    BattleClientResult,
    BattleCoreInput,
    BattleCoreOutput,
    BattleResult,
    BattleRoundResult,
    BattleSideSnapshot,
    BattleSideType,
    BattleSimpleEvent,
    BattleSimpleReport,
    BattleSkillSnapshot,
    BattleSkillType,
    BattleUnitSnapshot,
    BattleViewEvent,
    BattleViewEventType,
    BattleWinner,
} from "./BattleSnapshot";

/**
 * 最小可执行 BattleCore。
 *
 * 这版的目标不是完整复刻商业项目战斗，而是先把：
 * - 前后端共用算法
 * - 固定随机数
 * - 回合循环
 * - 出手顺序
 * - 基础伤害
 * - 胜负判定
 * 这条主链打通。
 *
 * 当前规则非常克制：
 * 1. 只实现普攻和主动技能
 * 2. 不处理复杂 Buff、控制、反击、召唤
 * 3. 主动技能默认按 damageRate 和 targetCount 生效
 * 4. 伤害公式先用最基础版本，后续你可以再替换
 */
export class BattleCore {
    /**
     * 执行一场战斗。
     *
     * 前端和后端都应该直接调用这个方法，确保输入一致时结果一致。
     */
    public static runBattle(input: BattleCoreInput): BattleCoreOutput {
        const scale = input.execution.fixedPointScale || 10000;
        const rng = new XorShift32(input.snapshot.seed);
        const state = BattleState.fromInput(input);
        const rounds: BattleRoundResult[] = [];

        for (let round = 1; round <= input.snapshot.maxRound; round++) {
            if (state.isFinished()) {
                break;
            }

            const actions = this.runRound(state, round, scale, rng);
            if (actions.length > 0) {
                rounds.push({
                    round,
                    actions,
                });
            }

            if (state.isFinished()) {
                break;
            }
        }

        const result = this.buildBattleResult(state, rounds.length);
        const aliveUnits = state.getAliveUnits();
        const report = this.buildSimpleReport(rounds);

        return { result, aliveUnits, rounds, report };
    }

    /** 从 BattleCoreOutput 提取结算请求里常用的 clientResult。 */
    public static buildClientResult(output: BattleCoreOutput): BattleClientResult {
        return {
            winner: output.result.winner,
            round: output.result.round,
            totalDamage: output.result.totalDamage,
            aliveUnits: output.aliveUnits,
        };
    }

    /**
     * 把回合结果转换成前端表现事件。
     *
     * 如果你前端想把“计算”和“播放”拆开，可以直接使用这个方法。
     */
    public static buildViewEvents(output: BattleCoreOutput): BattleViewEvent[] {
        const events: BattleViewEvent[] = [];

        for (let i = 0; i < output.rounds.length; i++) {
            const roundResult = output.rounds[i];
            events.push({
                type: BattleViewEventType.RoundStart,
                round: roundResult.round,
            });

            for (let j = 0; j < roundResult.actions.length; j++) {
                const action = roundResult.actions[j];
                events.push({
                    type: BattleViewEventType.Action,
                    round: roundResult.round,
                    actorUid: action.actorUid,
                    skillId: action.skillId,
                });

                for (let k = 0; k < action.targets.length; k++) {
                    const target = action.targets[k];

                    if ((target.damage || 0) > 0) {
                        events.push({
                            type: BattleViewEventType.Damage,
                            round: roundResult.round,
                            actorUid: action.actorUid,
                            targetUid: target.targetUid,
                            skillId: action.skillId,
                            damage: target.damage,
                            hpAfter: target.hpAfter,
                        });
                    }

                    if ((target.heal || 0) > 0) {
                        events.push({
                            type: BattleViewEventType.Heal,
                            round: roundResult.round,
                            actorUid: action.actorUid,
                            targetUid: target.targetUid,
                            skillId: action.skillId,
                            heal: target.heal,
                            hpAfter: target.hpAfter,
                        });
                    }

                    if (target.dead) {
                        events.push({
                            type: BattleViewEventType.Dead,
                            round: roundResult.round,
                            actorUid: action.actorUid,
                            targetUid: target.targetUid,
                            skillId: action.skillId,
                            hpAfter: target.hpAfter,
                        });
                    }
                }
            }

            events.push({
                type: BattleViewEventType.RoundEnd,
                round: roundResult.round,
            });
        }

        return events;
    }

    /** 执行单回合。 */
    private static runRound(state: BattleState, round: number, scale: number, rng: XorShift32): BattleActionResult[] {
        const order = state.getActionOrder();
        const actions: BattleActionResult[] = [];

        for (let i = 0; i < order.length; i++) {
            const actor = order[i];
            if (!actor.isAlive()) {
                continue;
            }

            const enemySide = actor.side === BattleSideType.Attacker
                ? BattleSideType.Defender
                : BattleSideType.Attacker;

            if (!state.hasAliveUnits(enemySide)) {
                break;
            }

            const skill = this.selectSkill(actor);
            const targets = state.selectTargets(enemySide, skill, rng);
            if (targets.length === 0) {
                continue;
            }

            const rageBefore = actor.rage;
            const targetResults: BattleActionTargetResult[] = [];

            for (let j = 0; j < targets.length; j++) {
                const target = targets[j];
                const damage = this.calcDamage(actor, target, skill, scale);
                target.hp = Math.max(0, target.hp - damage);
                actor.damageDone += damage;

                const targetResult: BattleActionTargetResult = {
                    targetUid: target.uid,
                    damage,
                    hpAfter: target.hp,
                    dead: target.hp <= 0,
                };

                targetResults.push(targetResult);
            }

            this.applyRage(actor, skill);

            actions.push({
                actorUid: actor.uid,
                skillId: skill.skillId,
                rageBefore,
                rageAfter: actor.rage,
                targets: targetResults,
            });

            if (!state.hasAliveUnits(enemySide)) {
                break;
            }
        }

        return actions;
    }

    /** 选择本次行动使用的技能。 */
    private static selectSkill(actor: BattleRuntimeUnit): BattleSkillSnapshot {
        const active = this.findSkill(actor.skills, BattleSkillType.Active);
        if (active && actor.rage >= 1000) {
            return active;
        }

        const normal = this.findSkill(actor.skills, BattleSkillType.Normal);
        if (normal) {
            return normal;
        }

        return actor.skills[0];
    }

    /** 根据技能类型寻找技能。 */
    private static findSkill(
        skills: BattleSkillSnapshot[],
        skillType: BattleSkillType,
    ): BattleSkillSnapshot | null {
        for (let i = 0; i < skills.length; i++) {
            if (skills[i].skillType === skillType) {
                return skills[i];
            }
        }

        return null;
    }

    /** 计算基础伤害。 */
    private static calcDamage(
        actor: BattleRuntimeUnit,
        target: BattleRuntimeUnit,
        skill: BattleSkillSnapshot,
        scale: number,
    ): number {
        const baseDamage = Math.max(1, actor.atk - target.def);
        const damageRate = skill.params && skill.params.damageRate
            ? skill.params.damageRate
            : scale;

        return Math.max(1, Math.floor((baseDamage * damageRate) / scale));
    }

    /** 处理怒气变化。 */
    private static applyRage(actor: BattleRuntimeUnit, skill: BattleSkillSnapshot): void {
        if (skill.skillType === BattleSkillType.Active) {
            actor.rage = 0;
            return;
        }

        actor.rage = Math.min(1000, actor.rage + 500);
    }

    /** 构建最终战斗结果。 */
    private static buildBattleResult(state: BattleState, roundCount: number): BattleResult {
        const attackerAlive = state.hasAliveUnits(BattleSideType.Attacker);
        const defenderAlive = state.hasAliveUnits(BattleSideType.Defender);
        let winner = BattleWinner.Draw;

        if (attackerAlive && !defenderAlive) {
            winner = BattleWinner.Attacker;
        } else if (!attackerAlive && defenderAlive) {
            winner = BattleWinner.Defender;
        } else if (attackerAlive && defenderAlive) {
            const attackerHp = state.getSideTotalHp(BattleSideType.Attacker);
            const defenderHp = state.getSideTotalHp(BattleSideType.Defender);

            if (attackerHp > defenderHp) {
                winner = BattleWinner.Attacker;
            } else if (defenderHp > attackerHp) {
                winner = BattleWinner.Defender;
            }
        }

        return {
            winner,
            round: roundCount,
            totalDamage: state.getDamageDone(BattleSideType.Attacker),
        };
    }

    /** 构建简化战报。 */
    private static buildSimpleReport(rounds: BattleRoundResult[]): BattleSimpleReport {
        const events: BattleSimpleEvent[] = [];

        for (let i = 0; i < rounds.length; i++) {
            const roundResult = rounds[i];
            for (let j = 0; j < roundResult.actions.length; j++) {
                const action = roundResult.actions[j];
                for (let k = 0; k < action.targets.length; k++) {
                    const target = action.targets[k];
                    events.push({
                        round: roundResult.round,
                        actorUid: action.actorUid,
                        skillId: action.skillId,
                        targetUid: target.targetUid,
                        damage: target.damage,
                        heal: target.heal,
                        hpAfter: target.hpAfter,
                    });
                }
            }
        }

        return {
            reportHash: SimpleHash.fromEvents(events),
            events,
        };
    }
}

/** 战斗运行时状态。 */
class BattleState {
    private readonly units: BattleRuntimeUnit[];

    private constructor(units: BattleRuntimeUnit[]) {
        this.units = units;
    }

    public static fromInput(input: BattleCoreInput): BattleState {
        const units: BattleRuntimeUnit[] = [];
        this.pushSideUnits(units, input.snapshot.attacker);
        this.pushSideUnits(units, input.snapshot.defender);
        return new BattleState(units);
    }

    private static pushSideUnits(target: BattleRuntimeUnit[], side: BattleSideSnapshot): void {
        for (let i = 0; i < side.units.length; i++) {
            target.push(BattleRuntimeUnit.fromSnapshot(side.units[i], side.side));
        }
    }

    public isFinished(): boolean {
        return !this.hasAliveUnits(BattleSideType.Attacker) || !this.hasAliveUnits(BattleSideType.Defender);
    }

    public hasAliveUnits(side: BattleSideType): boolean {
        for (let i = 0; i < this.units.length; i++) {
            if (this.units[i].side === side && this.units[i].isAlive()) {
                return true;
            }
        }

        return false;
    }

    /** 获取本回合行动顺序。 */
    public getActionOrder(): BattleRuntimeUnit[] {
        const aliveUnits: BattleRuntimeUnit[] = [];

        for (let i = 0; i < this.units.length; i++) {
            if (this.units[i].isAlive()) {
                aliveUnits.push(this.units[i]);
            }
        }

        aliveUnits.sort(compareActionOrder);
        return aliveUnits;
    }

    /** 选择目标。 */
    public selectTargets(
        side: BattleSideType,
        skill: BattleSkillSnapshot,
        rng: XorShift32,
    ): BattleRuntimeUnit[] {
        const candidates: BattleRuntimeUnit[] = [];

        for (let i = 0; i < this.units.length; i++) {
            if (this.units[i].side === side && this.units[i].isAlive()) {
                candidates.push(this.units[i]);
            }
        }

        candidates.sort(compareTargetOrder);

        if (candidates.length === 0) {
            return [];
        }

        const targetCount = skill.params && skill.params.targetCount
            ? Math.max(1, skill.params.targetCount)
            : 1;

        if (targetCount <= 1) {
            return [candidates[0]];
        }

        const result: BattleRuntimeUnit[] = [];
        const pool = candidates.slice();
        const count = Math.min(targetCount, pool.length);

        for (let i = 0; i < count; i++) {
            const index = rng.nextInt(pool.length);
            result.push(pool[index]);
            pool.splice(index, 1);
        }

        result.sort(compareTargetOrder);
        return result;
    }

    /** 获取存活单位摘要。 */
    public getAliveUnits(): BattleAliveUnit[] {
        const aliveUnits: BattleAliveUnit[] = [];

        for (let i = 0; i < this.units.length; i++) {
            if (this.units[i].isAlive()) {
                aliveUnits.push({
                    uid: this.units[i].uid,
                    hp: this.units[i].hp,
                });
            }
        }

        return aliveUnits;
    }

    /** 获取一方总剩余血量。 */
    public getSideTotalHp(side: BattleSideType): number {
        let totalHp = 0;

        for (let i = 0; i < this.units.length; i++) {
            if (this.units[i].side === side && this.units[i].isAlive()) {
                totalHp += this.units[i].hp;
            }
        }

        return totalHp;
    }

    /** 获取一方累计造成的伤害。 */
    public getDamageDone(side: BattleSideType): number {
        let totalDamage = 0;

        for (let i = 0; i < this.units.length; i++) {
            if (this.units[i].side === side) {
                totalDamage += this.units[i].damageDone;
            }
        }

        return totalDamage;
    }
}

/** 战斗运行时单位。 */
class BattleRuntimeUnit {
    public readonly uid: string;
    public readonly side: BattleSideType;
    public readonly pos: number;
    public readonly atk: number;
    public readonly def: number;
    public readonly speed: number;
    public readonly maxHp: number;
    public readonly skills: BattleSkillSnapshot[];

    public hp: number;
    public rage: number;
    public damageDone: number;

    private constructor(
        uid: string,
        side: BattleSideType,
        pos: number,
        atk: number,
        def: number,
        speed: number,
        maxHp: number,
        rage: number,
        skills: BattleSkillSnapshot[],
    ) {
        this.uid = uid;
        this.side = side;
        this.pos = pos;
        this.atk = atk;
        this.def = def;
        this.speed = speed;
        this.maxHp = maxHp;
        this.hp = maxHp;
        this.rage = rage;
        this.skills = skills;
        this.damageDone = 0;
    }

    public static fromSnapshot(unit: BattleUnitSnapshot, side: BattleSideType): BattleRuntimeUnit {
        return new BattleRuntimeUnit(
            unit.uid,
            side,
            unit.pos,
            unit.attrs.atk,
            unit.attrs.def,
            unit.attrs.speed,
            unit.attrs.maxHp,
            unit.rage,
            unit.skills,
        );
    }

    public isAlive(): boolean {
        return this.hp > 0;
    }
}

/** 固定随机数。前后端必须使用同一实现。 */
class XorShift32 {
    private seed: number;

    public constructor(seed: number) {
        this.seed = seed || 2463534242;
    }

    /** 返回 0 到 0xffffffff 之间的无符号整数。 */
    public next(): number {
        let x = this.seed | 0;
        x ^= x << 13;
        x ^= x >>> 17;
        x ^= x << 5;
        this.seed = x | 0;
        return this.seed >>> 0;
    }

    /** 返回 [0, max) 区间内的整数。 */
    public nextInt(max: number): number {
        if (max <= 1) {
            return 0;
        }

        return this.next() % max;
    }
}

/** 简单哈希。用于生成 reportHash。 */
class SimpleHash {
    public static fromEvents(events: BattleSimpleEvent[]): string {
        const text = JSON.stringify(events);
        let hash = 2166136261;

        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
        }

        return (hash >>> 0).toString(16);
    }
}

/** 行动顺序：速度降序，攻击方优先，站位升序。 */
function compareActionOrder(a: BattleRuntimeUnit, b: BattleRuntimeUnit): number {
    if (a.speed !== b.speed) {
        return b.speed - a.speed;
    }

    if (a.side !== b.side) {
        return a.side === BattleSideType.Attacker ? -1 : 1;
    }

    return a.pos - b.pos;
}

/** 目标顺序：站位升序。 */
function compareTargetOrder(a: BattleRuntimeUnit, b: BattleRuntimeUnit): number {
    return a.pos - b.pos;
}
