# issue #932 搬运回执 —— 曲非烟（AirScript handler 上线）

- 派活人：木婉清；请求方（源码提供方）：霍青桐
- 本棒范围：只搬运，不改业务口径、不改源码逻辑、不真写业务数据
- 结论：**新建上线成功，回读严格相等，两发零写入探针通过。真写联调不在本棒，未跑 `--真写`、未写业务行、未发企微、未提交 git。**

## 脚本与版本

- 在线脚本名：`ERP未审核-全量写入`
- scriptId：`V2-3K4zqKF5D5w01YKn3BMaWP`
- 期望/实际版本：`2026-12-10.1`
- 文档：《ERP 未审核》`cmu9WVT7NXtK`（https://www.kdocs.cn/l/cmu9WVT7NXtK）
- 本机源码：`D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md`（577 行 / 22902 字节 / md5 `ac2fdbe0b9f60b2941b3d984671ed13f`）
- 同步 webhook（无令牌、仅地址）：`https://www.kdocs.cn/api/v3/ide/file/cmu9WVT7NXtK/script/V2-3K4zqKF5D5w01YKn3BMaWP/sync_task`（文档段 = `cmu9WVT7NXtK`）

## 备份

- **新建，无旧原文可备**：粘前查得线上脚本 0 个、无同名脚本，故没有写前旧原文备份文件；没有产生 `工具/金山脚本/备份/ERP未审核-全量写入-*.txt`。
- 回滚料：本机源码 md 即上线原文（回读证明与线上逐字相同），如需回滚把该 md 先预演再真粘/真建。

## 收稿体检（复核留证，只读）

命令：

```bash
node "工具/金山脚本/收稿体检.cjs" --脚本 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md" --版本 "2026-12-10.1" --测试 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/tests/测试-写金山ERP未审核.cjs"
```

退出码：`0`。原文结论：

```text
=== 收稿体检
文件：AirScript-ERP未审核-全量写入.md｜577 行｜22902 字节
版本：2026-12-10.1（要 2026-12-10.1）
等号：=== 0 处｜!== 0 处（黄，不拦）｜== 0 处｜!= 0 处（红，宽松相等/不等）
红闸：粘后逐字节回读不一致（粘脚本.cjs 自动判；不一致立刻报错＋给备份路径）
自测：17 条断言真执行｜  ✓ handler：既有表头与契约对不上 → 整单拒绝，不误伤 /  /   17/17 通过

结论：通过
```

## 预演（只读）

```bash
node "工具/金山脚本/粘脚本.cjs" --文档 cmu9WVT7NXtK --看列表
# 退出码 0；输出：在线脚本 0 个：

node "工具/金山脚本/建脚本.cjs" --文档 cmu9WVT7NXtK --脚本名 "ERP未审核-全量写入" --脚本 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md"
# 退出码 0；输出：新建(预演)：线上没有同名脚本，--真建 会新建一个
```

## 真建（粘贴）命令与退出码

```bash
node "工具/金山脚本/贴脚本-套件.cjs" --脚本 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md" --文档 cmu9WVT7NXtK --脚本名 "ERP未审核-全量写入" --真建 --请求方 "霍青桐"
```

- 退出码：`0`
- 套件记录：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\挂脚本记录\贴-ERP未审核-全量写入-2026-12-10T03-06-45-659Z.json`
- 落盘原文关键行：

```text
  新建：ERP未审核-全量写入（V2-3K4zqKF5D5w01YKn3BMaWP）
  webhook：https://www.kdocs.cn/api/v3/ide/file/cmu9WVT7NXtK/script/V2-3K4zqKF5D5w01YKn3BMaWP/sync_task
  回读：577 行，与本机完全一致
【脚本】ERP未审核-全量写入
【版本】2026-12-10.1（577 行 / md5 ac2fdbe0b9f60b2941b3d984671ed13f）
【真写】线上原本无此脚本，无需备份旧版
【回读】回读：577 行，与本机完全一致
【确认人】霍青桐
```

注：套件探针段因当时尚未回填 webhook 而跳过（套件明示警告），随后已在下文按派活单两发载荷补跑（回读相等后、10 分钟内）。登《脚本大全》派活单未给项目/动作参数，本棒未登（见卡点）。

## 回读严格相等结论

- 回读行数：线上 `577` 行 = 本机 `577` 行
- 判定：**严格相等**（`建脚本.cjs` 回读为线上正文与本机文件全文 `===` 比较，工具判定「与本机完全一致」；不相等则按红线停手、不探针，本棒未触发）

## 配置回填（探针前完成；不含令牌明文）

- 目标文件：`D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/project-config/kdocs-airscript.json`
- 回填方式：由同目录 `kdocs-airscript.example.json` 拷出结构；`scripts.ERP未审核.webhookUrl` 填上行同步 webhook；顶层 `apiToken` 从本机既有配置 `D:/硅基公司/员工/03.巡检员·霍青桐/专项/改单表检查/project-config/kdocs-airscript.json` 内部复制（同账号同源），值未打印、未写进本回执、未提交 git。
- 路径段自检（不跑真写）：用写入方模块的 `读取配置()` 校验——输出 `读取配置自检:通过（webhook文档段=cmu9WVT7NXtK，apiToken非占位）`，退出码 0；且文档段比对 `cmu9WVT7NXtK == cmu9WVT7NXtK` 为真。

## 零写入探针（两发，配置填好后跑）

工具：`工具/金山脚本/探针.cjs --配置 <上行kdocs-airscript.json> --键 scripts.ERP未审核`

### 探针 1：只读探针

载荷原文：

```json
{"probe":true}
```

命令退出码：`0`。回包原文：

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"11:07:12.719","unix_time":1796872032719,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"11:07:12.722","unix_time":1796872032722,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"11:07:13.120","unix_time":1796872033120,"level":"info","args":["执行完毕"]}],"result":{"argumentPreview":"[object Object]","columnCount":11,"dataRows":0,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerEmpty":true,"headerNow":["","","","","","","","","","",""],"headerOk":false,"lastRow":0,"mode":"probe","scriptVersion":"2026-12-10.1","sheet":"工作表1","行形态":"未提供","行预览":""}},"error":"","status":"finished"}
```

期望判定：**通过** —— 回包含 `headerEmpty:true`、`dataRows:0`，且 `scriptVersion:"2026-12-10.1"`、`mode:"probe"`、`sheet:"工作表1"`、`columnCount:11`（空表预期：`headerOk:false` 是表头尚未写入，符合空表现状）。

### 探针 2：拒写探针（不带 allowWrite）

载荷原文：

```json
{"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","",""]],"requiredScriptVersion":"2026-12-10.1"}
```

命令（含 `--期望错 "缺少 allowWrite:true"`）退出码：`0`。回包原文：

```text
探针：载荷={"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","",""]],"requiredScriptVersion":"2026-12-10.1"}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"11:07:15.181","unix_time":1796872035181,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"11:07:15.184","unix_time":1796872035184,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"11:07:15.284","unix_time":1796872035284,"level":"info","args":["执行完毕"]}],"result":{"message":"缺少 allowWrite:true，未写入（探针应停在这里：停在写入之前）","mode":"rejected","rows":0,"scriptVersion":"2026-12-10.1","sheet":"工作表1","written":false}},"error":"","status":"finished"}
✓ 探针通过：命中『缺少 allowWrite:true』，脚本在线可执行且停在写入之前
```

期望判定：**通过** —— 回错含「缺少 allowWrite:true」，`written:false`、`mode:"rejected"`，停在写入之前。

### 探针 2 后只读复核（补充，仍零写入）

为坐实「一格不写」，探针 2 后又跑一发只读 `{"probe":true}`，退出码 `0`，回包关键字段仍为 `headerEmpty:true`、`dataRows:0`、`lastRow:0`、`scriptVersion:"2026-12-10.1"`。即拒写探针没有写进任何单元格，空表保持原样。

## 红线遵守

- 只跑探针（零写入）：未跑写入方 `--真写`，未写业务行进金山表，未发企微、未投信、未提交 git。
- 未遇 403、未遇 CDP 9512/9513 残留占用，连环重试未发生。
- 粘后回读严格相等后才探针；不等停手规则未触发。

## 卡点 / 接力

- **搬运卡点：无。** 球现在在木婉清手里（验收本回执后派真写联调棒），**无需老板操作**。
- 两点提醒（不阻塞验收）：
  1. 登《AirScript 脚本大全》：派活单未给大全项目/动作，本棒按单未登；如需登记请派单给项目名与动作键，我再补登并压行高。
  2. 本机配置 `project-config/kdocs-airscript.json` 当前在 git 里是未跟踪文件且未被 `.gitignore` 命中（已核：`git status` 为 `??`、`check-ignore` 无命中）。本棒未 `git add`/提交；请婉清/霍青桐决定给它加忽略或改 `.local.json` 命名，**切勿把含令牌的这份提交入库**。
