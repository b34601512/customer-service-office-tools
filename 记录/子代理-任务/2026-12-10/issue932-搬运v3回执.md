# #932 搬运 v3 回执（曲非烟）

- 脚本：`ERP未审核-全量写入`｜文档 id：`cmu9WVT7NXtK`｜线上脚本 id：`V2-3K4zqKF5D5w01YKn3BMaWP`
- 源码：`D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\scripts\AirScript-ERP未审核-全量写入.md`
- 期望/实测版本：`2026-12-10.3`（现行 v2 为 `2026-12-10.2`）｜派活人：木婉清｜请求方：霍青桐
- 本机源码：37996 字节，md5 `a1eb037fbe3e6819ca7b0e73003f2f12`，工具行数 840 行（`wc -l` 839）

## v2 备份路径

- 预演备份：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T04-03-01.txt`
  - 核：31243 字节，md5 `48a04e767d1fdf14ae049952084966b3`，`scriptVersion = '2026-12-10.2'`，工具行数 743 行。
- 真粘套件写前自动备份（与预演份逐字节相同，md5 同）：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T04-03-32.txt`

## 体检

收稿体检（带测试，退出码 0）：

```text
=== 收稿体检
文件：AirScript-ERP未审核-全量写入.md｜840 行｜37996 字节
版本：2026-12-10.3（要 2026-12-10.3）
等号：=== 0 处｜!== 0 处（黄，不拦）｜== 0 处｜!= 0 处（红，宽松相等/不等）
红闸：粘后逐字节回读不一致（粘脚本.cjs 自动判；不一致立刻报错＋给备份路径）
自测：32 条断言真执行｜  ✓ handler v3：probe 与无 allowWrite 拒写对预置手填零触碰 /  /   32/32 通过

结论：通过
```

预演（只读，退出码 0）：本机 `scriptVersion=2026-12-10.3` 840 行；线上 `ERP未审核-全量写入（V2-3K4zqKF5D5w01YKn3BMaWP）｜743 行｜scriptVersion=2026-12-10.2`，内容不同（预期）。

## 真粘退出码与回读结论

- 命令：`贴脚本-套件.cjs --脚本 <v3 md> --文档 cmu9WVT7NXtK --脚本名 ERP未审核-全量写入 --真粘 --请求方 霍青桐 --跳过探针 --跳过大全`
  - 注：套件一次只跑一发探针、且本棒要求三发，故套件的探针/大全步跳过，探针随即按任务书手工三发（见下）；套件记录 json 里「探针：跳过」以本回执三发原文为准。
- 退出码：`0`
- 回读：`✓ 已写入，回读 840 行，与本地文件完全一致`（逐字节严格相等）
- 套件记录：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\挂脚本记录\贴-ERP未审核-全量写入-2026-12-10T04-03-17-106Z.json`

## 三发探针原文

配置键：`scripts.ERP未审核`（配置 `D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\project-config\kdocs-airscript.json`，令牌未入本回执）。

### 第 1 发：probe（真粘后 12:03:58，退出码 0）

载荷（工具内层 argv）：`{"probe":true}`

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"12:03:58.651","unix_time":1796875438651,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"12:03:58.654","unix_time":1796875438654,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"12:03:58.837","unix_time":1796875438837,"level":"info","args":["执行完毕"]}],"result":{"argumentPreview":"[object Object]","assignmentsDropped":0,"assignmentsPreserved":0,"columnCount":12,"dataRows":8,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注","安排谁去处理了"],"headerEmpty":false,"headerLegacy11":true,"headerNow":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注",""],"headerOk":false,"lastRow":9,"leakMarkedRows":0,"mode":"probe","scriptVersion":"2026-12-10.3","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["探针模式不应用样式"],"行形态":"未提供","行预览":""}},"error":"","status":"finished"}
✓ 探针有返回（HTTP 200）；没给 --期望错，请自己核对返回是否正常
```

核对：`scriptVersion=2026-12-10.3`、`columnCount=12`、`headerLegacy11=true`、`headerOk=false`（现表仍 v2 的 11 列头，属正常迁移态）、`dataRows=8`、`assignmentsPreserved=0`、`assignmentsDropped=0`、`stylesApplied=[]`，均合任务书预期。

### 第 2 发：拒写（12:04:03，退出码 0，命中期望错）

载荷（工具内层 argv，12 列一行、无 allowWrite）：`{"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","","",""]],"requiredScriptVersion":"2026-12-10.3"}`

```text
探针：载荷={"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","","",""]],"requiredScriptVersion":"2026-12-10.3"}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"12:04:03.984","unix_time":1796875443984,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"12:04:03.987","unix_time":1796875443987,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"12:04:04.087","unix_time":1796875444087,"level":"info","args":["执行完毕"]}],"result":{"assignmentsDropped":0,"assignmentsPreserved":0,"leakMarkedRows":0,"message":"缺少 allowWrite:true，未写入（探针应停在这里：停在写入之前）","mode":"rejected","rows":0,"scriptVersion":"2026-12-10.3","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["拒写不应用样式"],"written":false}},"error":"","status":"finished"}
✓ 探针通过：命中『缺少 allowWrite:true』，脚本在线可执行且停在写入之前
```

核对：错含「缺少 allowWrite:true」、`written=false` 零写入。

### 第 3 发：复核 probe（12:04:08，退出码 0）

载荷（工具内层 argv）：`{"probe":true}`

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"12:04:08.262","unix_time":1796875448262,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"12:04:08.265","unix_time":1796875448265,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"12:04:08.440","unix_time":1796875448440,"level":"info","args":["执行完毕"]}],"result":{"argumentPreview":"[object Object]","assignmentsDropped":0,"assignmentsPreserved":0,"columnCount":12,"dataRows":8,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注","安排谁去处理了"],"headerEmpty":false,"headerLegacy11":true,"headerNow":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注",""],"headerOk":false,"lastRow":9,"leakMarkedRows":0,"mode":"probe","scriptVersion":"2026-12-10.3","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["探针模式不应用样式"],"行形态":"未提供","行预览":""}},"error":"","status":"finished"}
✓ 探针有返回（HTTP 200）；没给 --期望错，请自己核对返回是否正常
```

核对：拒写后复核仍 `dataRows=8`、`scriptVersion=2026-12-10.3`、`columnCount=12`，数据未被探针改动。

## 卡点 / 边界

- 无卡点。未跑 `--真写`（归联调棒），未改源码，未写任何业务数据/样式，未发企微、未投信、未提交 git；令牌未入本回执。
- 当前卡点/球在谁手里：球回木婉清/霍青桐联调棒——现表仍是 v2 的 11 列头（迁移态），首次带 allowWrite 真写时脚本会把表头补为 12 列（L 列「安排谁去处理了」）。
- 是否需要老板动手：无需你操作。
