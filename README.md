# Cocos + Node Shared Battle Demo

这是一个给 **Cocos Creator 2.4 前端** 和 **Node.js 后端** 共用的 TypeScript 战斗计算核心示例。

项目目标是把战斗中会影响结果的逻辑沉到同一份 `BattleCore` 里，让前端负责本地计算和播放表现，后端负责使用同一份输入重新计算、校验并结算奖励。

## 项目结构

```text
.
+-- src/shared/
|   +-- BattleCore.ts       # 战斗执行逻辑
|   +-- BattleSnapshot.ts   # 战斗协议、快照、结果和表现事件类型
+-- examples/node/          # Node 侧演示和简易战斗表现日志
+-- dist/node/              # TypeScript 编译后的 CommonJS 产物
+-- package.json
+-- tsconfig.shared.json
```

当前仓库包含共享战斗核心和一份 Node demo。`demo:round` 用日志模拟战斗表现播放，`demo:node` 模拟“后端下发快照、前端本地播放、后端复算结算”的完整链路。

## 核心思路

一场战斗推荐按下面的流程运行：

1. 前端请求开始战斗，只上传关卡、阵容、玩法类型等意图数据。
2. 后端校验玩家阵容、关卡、配置版本等条件。
3. 后端生成 `battleId`、`snapshot` 和 `execution` 返回给前端。
4. 前端用 `BattleCore.runBattle({ snapshot, execution })` 本地计算战斗。
5. 前端根据 `rounds` 或 `BattleCore.buildViewEvents(output)` 播放战斗表现。
6. 战斗结束后，前端上传 `clientResult`，可选上传 `report`。
7. 后端用保存的同一份 `snapshot + execution` 再跑一遍 `BattleCore`。
8. 后端比对结果，通过后发放奖励、推进关卡或记录结算。

关键点是：前端和后端必须使用同一份 `snapshot`、同一份 `execution`、同一版 `BattleCore`。

## 安装与构建

安装依赖：

```bash
npm install
```

编译共享战斗核心：

```bash
npm run build
```

编译后会生成：

```text
dist/node/BattleCore.js
dist/node/BattleCore.d.ts
dist/node/BattleSnapshot.js
dist/node/BattleSnapshot.d.ts
```

运行战斗表现日志 demo：

```bash
npm run demo:round
```

`demo:round` 会把 `BattleCore.buildViewEvents(output)` 生成的事件数组当成队列逐条播放。当前示例用 `await sleep(...)` 模拟动画耗时，每个事件播放完才会继续下一个事件。

运行前后端复算结算 demo：

```bash
npm run demo:node
```

## 主要 API

### `BattleCore.runBattle(input)`

执行一场完整战斗。

```ts
import { BattleCore } from "./shared/BattleCore";

const output = BattleCore.runBattle({
    snapshot,
    execution,
});
```

返回的 `output` 包含：

```ts
{
    result,      // 最终胜负、结束回合、总伤害
    aliveUnits,  // 战斗结束后仍存活的单位
    rounds,      // 每回合、每次行动、每个目标的结算明细
    report,      // 简化战报和 reportHash
}
```

### `BattleCore.buildClientResult(output)`

从完整战斗输出中提取客户端结算上报常用字段。

```ts
const clientResult = BattleCore.buildClientResult(output);
```

### `BattleCore.buildViewEvents(output)`

把 `rounds/actions/targets` 转成前端播放层更容易消费的事件流。

```ts
const events = BattleCore.buildViewEvents(output);
```

事件类型定义在 `BattleViewEventType` 中，包括：

```text
round_start
action
damage
heal
dead
round_end
```

## 战斗规则概览

当前 `BattleCore` 是一个简化版自动战斗核心，已经打通了复算主链路：

- 回合循环：最多执行 `snapshot.maxRound` 回合。
- 出手顺序：速度高者先行动；速度相同时攻击方优先；同阵营按站位升序。
- 技能选择：怒气达到 `1000` 时优先使用主动技能，否则使用普攻。
- 目标选择：默认攻击敌方站位最靠前的存活单位；多目标技能会用固定随机数从候选池中抽取。
- 伤害公式：`max(1, floor(max(1, atk - def) * damageRate / fixedPointScale))`。
- 怒气规则：普攻后增加 `500` 怒气，主动技能释放后怒气清零。
- 胜负判定：一方全灭时另一方胜；超过最大回合且双方存活时，剩余总血量高的一方胜；血量相同为平局。

当前版本暂未实现复杂 Buff、控制、反击、召唤、暴击、命中、治疗公式等完整商业战斗规则。相关字段已经在协议中预留，可以继续扩展。

## Cocos Creator 2.4 接入建议

Cocos 侧建议直接复用 `src/shared` 中的 TypeScript 源码，或把共享代码作为构建流程的一部分同步到 Cocos 项目中。

前端只需要关心三件事：

1. 从后端拿到 `snapshot` 和 `execution`。
2. 调用 `BattleCore.runBattle(...)` 得到确定性结果。
3. 使用 `rounds` 或 `buildViewEvents(...)` 驱动动画播放。

示例：

```ts
import { BattleCore } from "./shared/BattleCore";

const output = BattleCore.runBattle({
    snapshot: startResp.snapshot,
    execution: startResp.execution,
});

const viewEvents = BattleCore.buildViewEvents(output);
const clientResult = BattleCore.buildClientResult(output);
```

播放层不要再自行推导伤害、死亡、胜负等会影响结算的结果，只消费 `BattleCore` 的输出。

实际接 Cocos 时，建议把 `BattleViewEvent[]` 当作播放队列维护一个下标。每次取一个事件播放，等动作、飘字、死亡动画等表现完成后，再调用 `playNext()` 播放下一条。Node demo 里的 `playBattleEvents(...)` 用定时器模拟了这个过程。

## Node.js 后端接入建议

Node 侧可以使用编译后的 CommonJS 产物：

```js
const { BattleCore } = require("./dist/node/BattleCore");

const serverOutput = BattleCore.runBattle({
    snapshot,
    execution,
});

const serverClientResult = BattleCore.buildClientResult(serverOutput);
```

结算时建议至少校验：

- `winner`
- `round`
- `totalDamage`
- `aliveUnits`
- 可选校验 `report.reportHash`

后端不要信任客户端上传的阵容属性、技能参数、随机种子等核心数据。更稳妥的方式是：后端开始战斗时生成并保存完整 `snapshot`，结算时只接受客户端结果摘要，然后用保存的快照复算。

## 快照与配置版本

`BattleSnapshot` 中包含：

- `battleId`
- `battleType`
- `playerId`
- `ruleVersion`
- `configVersion`
- `seed`
- `maxRound`
- `attacker`
- `defender`

`BattleExecutionConfig` 中包含：

- `coreVersion`
- `rngName`
- `fixedPointScale`
- `verifyMode`

这些字段建议一起参与后端校验和日志记录。当前随机数实现是 `XorShift32`，只要前后端输入一致，多目标随机选择也会稳定复现。

## 后续可扩展方向

- 增加单元测试，覆盖出手顺序、怒气、伤害公式、多目标随机、胜负判定。
- 扩展技能效果系统，例如治疗、Buff、控制、持续伤害、反击、暴击。
- 增加 Cocos 播放层示例，把 `BattleViewEvent` 映射到角色动作、飘字、死亡表现。
- 为后端结算增加 `reportHash`、版本号、配置版本的严格校验示例。
