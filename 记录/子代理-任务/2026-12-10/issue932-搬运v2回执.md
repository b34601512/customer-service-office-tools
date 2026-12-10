# #932 搬运 v2 回执（曲非烟）

- 脚本名：`ERP未审核-全量写入`
- 文档 id：`cmu9WVT7NXtK`（《ERP 未审核》，子表「工作表1」）
- 在线脚本 id：`V2-3K4zqKF5D5w01YKn3BMaWP`（预演/真粘工具输出）
- 期望/实际版本：`2026-12-10.2`（线上原 v1：`2026-12-10.1`）
- 源码 md：`D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\scripts\AirScript-ERP未审核-全量写入.md`（31243 字节，md5 `48a04e767d1fdf14ae049952084966b3`）
- 请求方：霍青桐；派活人：木婉清
- 结论：覆盖上线完成；只读探针 + 拒写探针 + 复核探针三发均 HTTP 200 且符合预期；未跑 `--真写`、未写业务行、未染样式。球在婉清验收，下一步真写联调应用样式归下一棒。
- 卡点：无。

## 行数口径说明（防误读）

任务单写 v2 742 行、v1 577 行。工具按 `split(/\r?\n/)` 计行，文件末尾带换行时多 1：

- v2：`wc -l` 742 行（任务单口径）／工具计 743 行。
- v1：工具计 577 行（与任务单一致）／`wc -l` 576 行。

回读「严格相等」靠工具逐字节比对（`回内容 === 新内容`），不是只比行数，见下。

## 1. v1 备份（粘前留底）

预演（`粘脚本.cjs` 无 `--真粘`）即读线上原文并写备份，确认确为 v1 全文后再真粘：

- 预演备份：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T03-48-57.txt`
  - 工具计 577 行，`scriptVersion='2026-12-10.1'`（第 40 行），22902 字节，md5 `ac2fdbe0b9f60b2941b3d984671ed13f`（与 v1 建脚本回执记录的 md5 一致）。
- 真粘时工具自动再备份一次（同为 v1 全文，md5 与上相同）：
  `D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T03-49-21.txt`
- 回滚法：任一备份文件当 `--脚本` 先预演再 `--真粘`（工具 README 口径）。

粘前 CDP 9512 无监听（`ECONNREFUSED`），无残留占用，未杀任何进程。

## 2. 收稿体检结论

命令：

```bash
node 工具/金山脚本/收稿体检.cjs --脚本 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md" --版本 2026-12-10.2 --测试 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/tests/测试-写金山ERP未审核.cjs"
```

原文（退出码 0）：

```text
=== 收稿体检
文件：AirScript-ERP未审核-全量写入.md｜743 行｜31243 字节
版本：2026-12-10.2（要 2026-12-10.2）
等号：=== 0 处｜!== 0 处（黄，不拦）｜== 0 处｜!= 0 处（红，宽松相等/不等）
红闸：粘后逐字节回读不一致（粘脚本.cjs 自动判；不一致立刻报错＋给备份路径）
自测：23 条断言真执行｜  ✓ handler 美化：真空全量只剩表头样式、漏处理标记 0、旧数据行尾样式清 /  /   23/23 通过

结论：通过
```

真粘套件内又跑了一遍无 `--测试` 的体检，同样「结论：通过」。

## 3. 预演（只读）

命令：

```bash
node 工具/金山脚本/粘脚本.cjs --脚本 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md" --文档 cmu9WVT7NXtK --脚本名 "ERP未审核-全量写入"
```

原文（退出码 0）：

```text
  本机：AirScript-ERP未审核-全量写入.md｜743 行｜scriptVersion=2026-12-10.2
  线上：ERP未审核-全量写入（V2-3K4zqKF5D5w01YKn3BMaWP）｜577 行｜scriptVersion=2026-12-10.1
  备份：D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T03-48-57.txt
  ── 预演：本机 743 行 / 线上 577 行，内容不同；
     要真写：加 --真粘（会覆盖线上，写前已备份）。
```

同名脚本 1 个，无多支同名；未出现 403。

## 4. 真粘命令与退出码

用套件一条命令（带 `--请求方 霍青桐`）；套件一次只支持一发探针，本棒要三发探针，故套件跑时带 `--跳过探针 --跳过大全`，探针随后单独三发（见第 6 节，婉清验收以本回执为准，不要误读套件记录里「探针跳过」）：

```bash
node 工具/金山脚本/贴脚本-套件.cjs --脚本 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/scripts/AirScript-ERP未审核-全量写入.md" --文档 cmu9WVT7NXtK --脚本名 "ERP未审核-全量写入" --真粘 --请求方 "霍青桐" --跳过探针 --跳过大全
```

关键输出（退出码 0）：

```text
  本机：AirScript-ERP未审核-全量写入.md｜743 行｜scriptVersion=2026-12-10.2
  线上：ERP未审核-全量写入（V2-3K4zqKF5D5w01YKn3BMaWP）｜577 行｜scriptVersion=2026-12-10.1
  备份：D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\备份\ERP未审核-全量写入-2026-12-10T03-49-21.txt
  ✓ 已写入，回读 743 行，与本地文件完全一致
```

套件记录：`D:\硅基公司\员工\24.金山脚本员·曲非烟\工具\金山脚本\挂脚本记录\贴-ERP未审核-全量写入-2026-12-10T03-49-05-916Z.json`

## 5. 回读严格相等

```text
✓ 已写入，回读 743 行，与本地文件完全一致
```

工具实现为回读文本与本机文件逐字节 `===` 比对，一致才算成功（不一致退出码 5 并给备份路径）；本次一致（任务单口径 742 行／工具计 743 行，差异仅末尾换行计数，见开头口径说明）。

## 6. 零写入探针三发（原文）

配置（路径可写，令牌值不进回执）：`D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\project-config\kdocs-airscript.json`，键 `scripts.ERP未审核`。

### 第 1 发：只读探针 `{"probe":true}`（退出码 0）

```bash
node 工具/金山脚本/探针.cjs --配置 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/project-config/kdocs-airscript.json" --键 "scripts.ERP未审核" --载荷 '{"probe":true}' --最多字符 8000
```

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"11:49:34.043","unix_time":1796874574043,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"11:49:34.047","unix_time":1796874574047,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"11:49:34.171","unix_time":1796874574171,"level":"info","args":["执行完毕"]}],"result":{"argumentPreview":"[object Object]","columnCount":11,"dataRows":8,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerEmpty":false,"headerNow":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerOk":true,"lastRow":9,"leakMarkedRows":0,"mode":"probe","scriptVersion":"2026-12-10.2","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["探针模式不应用样式"],"行形态":"未提供","行预览":""}},"error":"","status":"finished"}
✓ 探针有返回（HTTP 200）；没给 --期望错，请自己核对返回是否正常
```

核对：`scriptVersion:"2026-12-10.2"`、`mode:"probe"`、`headerOk:true`、`dataRows:8`、`lastRow:9`、`written` 未出现（探针结果对象无此字段，脚本探针分支不写）、`stylesApplied:[]`。与期望一致。

### 第 2 发：拒写探针（rows 一行探针数据 + requiredScriptVersion，不带 allowWrite）（退出码 0）

```bash
node 工具/金山脚本/探针.cjs --配置 "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/project-config/kdocs-airscript.json" --键 "scripts.ERP未审核" --载荷 '{"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","",""]],"requiredScriptVersion":"2026-12-10.2"}' --期望错 "缺少 allowWrite:true" --最多字符 8000
```

```text
探针：载荷={"rows":[["探针单号","探针平台","探针店铺","2026-12-10 00:00","0","探针平台单号","否","","探针状态","",""]],"requiredScriptVersion":"2026-12-10.2"}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"11:49:34.781","unix_time":1796874574781,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"11:49:34.784","unix_time":1796874574784,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"11:49:34.885","unix_time":1796874574885,"level":"info","args":["执行完毕"]}],"result":{"leakMarkedRows":0,"message":"缺少 allowWrite:true，未写入（探针应停在这里：停在写入之前）","mode":"rejected","rows":0,"scriptVersion":"2026-12-10.2","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["拒写不应用样式"],"written":false}},"error":"","status":"finished"}
✓ 探针通过：命中『缺少 allowWrite:true』，脚本在线可执行且停在写入之前
```

核对：错含「缺少 allowWrite:true」、`written:false`、`rows:0`、`stylesApplied:[]`、`stylesSkipped:["拒写不应用样式"]`、`scriptVersion:"2026-12-10.2"`、`mode:"rejected"`。一格不写、不染样式。

### 第 3 发：只读复核（退出码 0，坐实零写入）

同第 1 发命令与载荷 `{"probe":true}`，原文：

```text
探针：载荷={"probe":true}，HTTP 200
{"data":{"logs":[{"filename":"\u003csystem\u003e","timestamp":"11:49:35.494","unix_time":1796874575494,"level":"info","args":["脚本环境(2.0)初始化..."]},{"filename":"\u003csystem\u003e","timestamp":"11:49:35.496","unix_time":1796874575496,"level":"info","args":["已开始执行"]},{"filename":"\u003csystem\u003e","timestamp":"11:49:35.609","unix_time":1796874575609,"level":"info","args":["执行完毕"]}],"result":{"argumentPreview":"[object Object]","columnCount":11,"dataRows":8,"expectedHeader":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerEmpty":false,"headerNow":["单号","平台","店铺","支付时间","金额","平台单号","漏处理","原因","状态","卖家备注","买家备注"],"headerOk":true,"lastRow":9,"leakMarkedRows":0,"mode":"probe","scriptVersion":"2026-12-10.2","sheet":"工作表1","stylesApplied":[],"stylesSkipped":["探针模式不应用样式"],"行形态":"未提供","行预览":""}},"error":"","status":"finished"}
✓ 探针有返回（HTTP 200）；没给 --期望错，请自己核对返回是否正常
```

核对：复核后仍 `dataRows:8`、`lastRow:9`、`headerOk:true` 不变 —— 拒写探针零写入坐实。

## 7. 边界自查

- 未跑 `--真写`、未写任何业务行、未改表数据、未应用样式（探针与拒写均为 `stylesApplied:[]`）。
- 未发企微、未投信、未提交 git；未打印/记录令牌值与 webhook 地址（仅配置路径与键名）。
- 未改源码逻辑（纯搬运）；源码 md5 与套件记录一致。
- 无 403、无 CDP 残留、无失败重试。
- 《AirScript 脚本大全》登记本棒未做（任务单未要求，套件 `--跳过大全`）；如需登记请婉清在验收时另派或下一棒带上。

## 卡点 / 接力

- 卡点：无。
- 球在木婉清手里：验收本棒后派真写联调（应用样式）下一棒。
- 老板需不需要动手：不需要（无需你操作）。
