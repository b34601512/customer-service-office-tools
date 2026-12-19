# 任务：天猫 tmall6 → tmall2 严格单次只读复验（2026-12-15 晚）

工作目录：`D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/后台售后服务单漏处理检查项目`

## 背景与目标
今晚要补齐今日天猫退款单与概览：#1013/#1014 之前 15:27–15:33 冷却复验时 tmall1 成功（686 单，概览 500 镜像，24h待处理0），tmall2 第 28 页风控停手，tmall6 未跑。现在约 3 小时冷却后，做严格单次串行只读复验：**先 tmall6，成功后才尝试 tmall2**。不允许重试同一店。

## 铁律
- 平台后台只读：只运行采集/概览脚本，不点「同意退款/审核/提交」等业务按钮。
- 任何一店出现登录失效、滑块、验证码、`FAIL_SYS_USER_VALIDATE`/`RGV587` 风控、25s 超时、退出码非 0：**立即停手，不重试该店**；若 tmall6 失败则不跑 tmall2。
- 启动浏览器必须是脚本自己的正常窗口流程；遇验证保持窗口、停手，不绕过。
- 不开新代码改动；不跑整轮 `checkAllPlatformsDaily.js`；不写金山表；不发企微/群/私信；不 git commit。
- 每店做完或失败后必须按 profileDir 精确关闭本轮拉起的 Chrome 子进程树，并 `node D:/硅基公司/共享/登录态/锁.cjs 释放 天猫/<店铺共享键>`；复查无残留。

## 步骤
预检（只读）：
1. `node D:/硅基公司/共享/登录态/锁.cjs 看` 记录锁状态（tmall6 旧过期锁不要手删；取锁会接管过期锁）。
2. 检查端口 9441/9442/9443 和共享天猫 profile 的残留 Chrome；有残留先报告不要动手（此前已确认无残留）。
3. 确认 `runtime/退款货物/退款单-tmall6-20261215.json` 与 `runtime/退款货物/退款单-tmall2-20261215.json` 当前不存在（存在则停下报告，别覆盖）。

### 第一店：tmall6（德迩杰旗舰店）
日志目录：`runtime/logs/复验1013-1014-二轮/`（自行建）
1. `node src/tools/probe-page.js --platform tmall --store tmall6 --url "https://qn.taobao.com/home.htm/trade-platform/refund-list" --seconds 4`
   - 记录退出码、标题/URL、是否验证/登录页、JSON 响应数。
2. `node src/tools/采退款单-天猫.cjs --store tmall6 --attach`
   - 记录起止、退出码、关键日志（进行中/退款成功条数、页数、有无风控原文）。
3. 若成功（退出码 0）：`node src/tools/tmall-refund-overview.js --store tmall6`
   - 默认输出写 `runtime/tmall/概览-tmall6.json`（这是今天一直未成功的文件，允许覆盖；先备份旧失败文件到日志目录）。
   - 记录退出码、stats（24小时内待处理/待处理售后等）、订单镜像数、checkedAt。
4. 收尾：按 tmall6 profileDir 精确关闭本轮 Chrome 并释放 tmall6 锁。

### 第二店：仅当 tmall6 成功才跑 tmall2（DEDAKJ旗舰店）
1. `node src/tools/probe-page.js --platform tmall --store tmall2 --url "https://qn.taobao.com/home.htm/trade-platform/refund-list" --seconds 4`
2. `node src/tools/采退款单-天猫.cjs --store tmall2 --attach`
3. 若成功：`node src/tools/tmall-refund-overview.js --store tmall2`（默认写 `runtime/tmall/概览-tmall2.json`，先备份旧失败文件）。
4. 收尾关 Chrome、释放 tmall2 锁。

## 回执
写到 `D:/桌面/木婉清/记录/巡检/跟进-1013-1014-二轮复验-20261215.md`，逐店列出：命令、起止、退出码、关键日志原文、产物路径/核对数、失败原文（如有）、收尾与最终锁状态、是否中途停手及原因、未做事项。不得夸大或把失败写成成功。
