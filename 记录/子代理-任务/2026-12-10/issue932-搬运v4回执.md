# #932 搬运 v4 回执（曲非烟）

- 脚本：`ERP未审核-全量写入`｜文档 id：`cmu9WVT7NXtK`｜线上脚本 id：`V2-3K4zqKF5D5w01YKn3BMaWP`（同 id/webhook 不变）
- 源码：`D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\scripts\AirScript-ERP未审核-全量写入.md`
- 期望/实测版本：`2026-12-10.4`（粘前线上为 v3 `2026-12-10.3`）｜派活人：木婉清｜请求方：霍青桐
- 本机源码：38090 字节，md5 `62459520dd6c175fcafff90601506d39`，`wc -l` 859 行（工具行数 860 行，尾换行切分差）

## v3 备份路径

- 预演备份：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T05-21-50.txt`
  - 核：37996 字节，md5 `a1eb037fbe3e6819ca7b0e73003f2f12`，`var scriptVersion = '2026-12-10.3'`，`wc -l` 839 行（工具行数 840 行）。
- 真粘套件写前自动备份（与预演份逐字节相同，md5 同）：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T05-22-14.txt`

## 体检

粘前收稿体检（期望 `.4`，退出码 0）：

```text
=== 收稿体检
文件：AirScript-ERP未审核-全量写入.md｜860 行｜38090 字节
版本：2026-12-10.4（要 2026-12-10.4）
等号：=== 0 处｜!== 0 处（黄，不拦）｜== 0 处｜!= 0 处（红，宽松相等/不等）
红闸：粘后逐字节回读不一致（粘脚本.cjs 自动判；不一致立刻报错＋给备份路径）

结论：通过
```

预演（只读，退出码 0）：本机 `scriptVersion=2026-12-10.4` 860 行；线上 `ERP未审核-全量写入（V2-3K4zqKF5D5w01YKn3BMaWP）｜840 行｜scriptVersion=2026-12-10.3`，内容不同（预期），预演即已备份线上 v3 全文（见上）。

测试三套（写金山28/检查32/读取器11）按任务书为霍青桐交付时婉清已核全绿，本棒未重复跑（源码 md5 与任务书一致）。

## 真粘退出码与回读结论

- 命令：`贴脚本-套件.cjs --脚本 <v4 md> --文档 cmu9WVT7NXtK --脚本名 ERP未审核-全量写入 --真粘 --请求方 霍青桐 --配置 <kdocs-airscript.json> --键 scripts.ERP未审核 --载荷 '{"probe":true}'`
  - 注：套件内第 1 发探针即下文「第 1 发」（粘完随即跑），第 2、3 发随即手工补跑（见下）；大全按本棒范围跳过（套件记录里「大全：跳过」）。
- 退出码：`0`
- 回读：`✓ 已写入，回读 860 行，与本地文件完全一致`（逐字节严格相等）
- 套件记录：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\挂脚本记录\贴-ERP未审核-全量写入-2026-12-10T05-21-59-376Z.json`

## 三发探针原文

配置键：`scripts.ERP未审核`（配置 `D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\project-config\kdocs-airscript.json`，令牌未入本回执）。载荷均为工具内层 argv（工具自动包 `Context.argv`）。

### 第 1 发：probe（真粘后套件内跑，13:22:15，退出码 0）

载荷：`{"probe":true}`

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"13:22:15.299","unix_time":1796880135299,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"13:22:15.302","unix_time":1796880135302,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"13:22:15.445","unix_time":1796880135445,"level":"info","args":["执行完毕"]}],"result":{"L列清掉格数":0,"argumentPreview":"[object Object]","clearedLCells":0,"columnCount":11,"dataRows":8,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerEmpty":false,"headerMigration12":true,"headerNow":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注","安排谁去处理了"],"headerOk":false,"lastRow":9,"leakMarkedRows":0,"migrationFrom12":true,"mode":"probe","scriptVersion":"2026-12-10.4","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["探针模式不应用样式、不清L列"],"行形态":"未提供","行预览":""}},"error":"","status":"finished"}
✓ 探针有返回（HTTP 200）；没给 --期望错，请自己核对返回是否正常
```

核对：`scriptVersion=2026-12-10.4` ✓、`columnCount=11` ✓、`headerMigration12=true`（`migrationFrom12=true`）✓、`headerNow` 12 项末项「安排谁去处理了」迁移态如实 ✓、`clearedLCells=0` ✓、`dataRows=8`（`lastRow=9`）✓、零样式（`stylesApplied=[]`）✓。`headerOk=false` 是现表仍 12 列头对 11 列契约的迁移态，合预期。

### 第 2 发：拒写（手工，13:22:21，退出码 0，命中期望错）

载荷（11 列一行、无 allowWrite）：`{"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","",""]],"requiredScriptVersion":"2026-12-10.4"}`

```text
探针：载荷={"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","",""]],"requiredScriptVersion":"2026-12-10.4"}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"13:22:21.938","unix_time":1796880141938,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"13:22:21.941","unix_time":1796880141941,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"13:22:22.041","unix_time":1796880142041,"level":"info","args":["执行完毕"]}],"result":{"L列清掉格数":0,"clearedLCells":0,"leakMarkedRows":0,"message":"缺少 allowWrite:true，未写入（探针应停在这里：停在写入之前）","mode":"rejected","rows":0,"scriptVersion":"2026-12-10.4","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["拒写不应用样式"],"written":false}},"error":"","status":"finished"}
✓ 探针通过：命中『缺少 allowWrite:true』，脚本在线可执行且停在写入之前
```

核对：错含「缺少 allowWrite:true」✓、`written=false` 零写入 ✓、`clearedLCells=0`、`stylesApplied=[]`。

### 第 3 发：复核 probe（手工，13:22:24，退出码 0）

载荷：`{"probe":true}`

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"13:22:24.986","unix_time":1796880144986,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"13:22:24.989","unix_time":1796880144989,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"13:22:25.137","unix_time":1796880145137,"level":"info","args":["执行完毕"]}],"result":{"L列清掉格数":0,"argumentPreview":"[object Object]","clearedLCells":0,"columnCount":11,"dataRows":8,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerEmpty":false,"headerMigration12":true,"headerNow":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注","安排谁去处理了"],"headerOk":false,"lastRow":9,"leakMarkedRows":0,"migrationFrom12":true,"mode":"probe","scriptVersion":"2026-12-10.4","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["探针模式不应用样式、不清L列"],"行形态":"未提供","行预览":""}},"error":"","status":"finished"}
✓ 探针有返回（HTTP 200）；没给 --期望错，请自己核对返回是否正常
```

核对：拒写后复核仍迁移态（`headerMigration12=true`、`headerNow` 末项「安排谁去处理了」）、`dataRows=8`、`scriptVersion=2026-12-10.4`、`clearedLCells=0`、零样式——探针未写任何数据、未清 L 列。

## 卡点 / 边界

- 无卡点，本棒闭环：v3 已备份 → v4 已覆盖上线 → 回读逐字节严格相等 → 三发探针全过（探针后即算闭环，本地每日真写不再被 v3 版本闸拒）。
- 未跑 `--真写`（迁移清 L 列归联调棒，探针不写、L 列现仍在表上，合预期）；未改源码，未写任何业务数据/样式，未发企微、未投信、未提交 git；令牌未入本回执。
- 当前卡点/球在谁手里：球回木婉清验收后派联调真写棒——首次带 `allowWrite:true` 真写时脚本会写 11 列并清掉 L 列整列（含表头格），回包 `clearedLCells` 为准，曲非烟本棒不代跑。
- 是否需要老板动手：无需你操作。
