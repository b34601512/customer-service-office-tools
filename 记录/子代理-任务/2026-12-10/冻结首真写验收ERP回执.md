# 子代理回执 · 冻结首真写验收（ERP 霍青桐岗：真写一次验后步）

- 日期：2026-12-10
- 项目：`D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查`，文档 `cmu9WVT7NXtK` / 工作表1
- 红线自查：`--真写` 只跑 1 次（成功退出码 0，未重试）；不动口径（11 列契约不变）；不发企微、不提交 git；令牌未进本回执。
- 结论一句话：**数据真写＋回读一致成立，冻结后步通过，独立复查窗格仍真只冻首行。**

## 1. 真写回包（handler）

命令：`node scripts/写金山ERP未审核.cjs --真写`（只 1 次，stdout 全文存 `runtime/冻结首真写验收-ERP-20261210.log`）

源文件：`runtime/未审核-20261210-091726.json`（列表总数 8、将写数据行 8、漏处理=是 2 条；今日最新源，干跑核对 11 列：单号｜平台｜店铺｜支付时间｜金额｜平台单号｜漏处理｜原因｜状态｜卖家备注｜买家备注）

handler 回包关键字段（原文摘自结果文件 `handler结果`）：

```json
{
  "scriptVersion": "2026-12-10.5",
  "mode": "overwrite",
  "sheet": "工作表1",
  "written": true,
  "rows": 8,
  "beforeRows": 8,
  "afterRows": 8,
  "mismatchedRows": 0,
  "leakMarkedRows": 2,
  "migrationFrom12": false,
  "clearedL": true,
  "clearedLCells": 0,
  "stylesSkipped": ["冻结由本地后步接口处理", "斑马纹未加(避免冲淡漏处理红)"]
}
```

判定：

- `scriptVersion=2026-12-10.5` ✓（期望 .5 命中）
- `stylesSkipped` 含「冻结由本地后步接口处理」✓；`stylesApplied` 14 项中无冻结项、`stylesSkipped` 也不再有冻结首行假报 ✓
- 数据回读逐行一致：结果文件 `写后回读比对={"一致":true,"不一致行数":0,"首条差异":"","实际行数":9,"期望行数":9}`（表头 1 行 + 数据 8 行）✓

真写 stdout 关键行原文：

```
[真写前][备份] 已读回现有 9 行存 D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\runtime\金山备份-ERP未审核-20261210-154846.json
[真写] handler 已写 8 行（beforeRows=8 afterRows=8 mismatchedRows=0） 漏处理标记行数=2 L列清掉=0格(迁移12列=false) 样式已应用=14项 样式未应用=2项
[真写][完成] 回读逐行比对一致：表头 1 行 + 数据 8 行（实际读回 9 行）；结果存 D:\硅基公司\员工\03.巡检员·霍青桐\专项\ERP未审核检查\runtime\金山写入结果-ERP未审核-20261210-154846.json
```

退出码：0

## 2. 结果文件路径与冻结字段

- 结果文件：`D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/runtime/金山写入结果-ERP未审核-20261210-154846.json`
- 写前备份：`D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/runtime/金山备份-ERP未审核-20261210-154846.json`
- `冻结错误`：`""`（空串，无错误）
- `冻结后步.验收`：

```json
{"通过":true,"标准":"frozen=true && paneInfo.cellLeftTop.row=1 && paneInfo.cellLeftTop.col=0 && frozenNoSplit=true","依据":"独立匿名只读回读（非登录态同会话读数、非 freezePanes 返回值）","时间":"2026-12-10T07:49:20.035Z"}
```

- `冻结后步.独立回读.判定`：

```json
{"frozen":true,"frozenNoSplit":true,"paneRow":1,"paneCol":0,"paneInfo":{"activePane":1,"cellLeftTop":{"row":1,"col":0},"wndPos":{"left":0,"top":1}},"wndTop":1,"activeCell":{"row":1,"col":0},"是否只冻首行":true,"说明":"真·只冻首行（row=1,col=0）"}
```

如实注明：本棒后步 `已正确短路=true`（冻前登录态读数已是 pane=(1,0)、visibleLT=(0,0)，工具幂等短路未重冻）；强制重冻/锚定路径此前已在《冻结工具修订回执》五表 5/5 达标留证，本棒验的是真写后全链的短路幂等＋独立回读路径。

## 3. 后步行原文（stdout）

```
[冻结后步] 通过：{"frozen":true,"frozenNoSplit":true,"paneRow":1,"paneCol":0,"paneInfo":{"activePane":1,"cellLeftTop":{"row":1,"col":0},"wndPos":{"left":0,"top":1}},"wndTop":1,"activeCell":{"row":1,"col":0},"是否只冻首行":true,"说明":"真·只冻首行（row=1,col=0）"}
```

数据结论与冻结结论分开报：本棒两者均通过（数据回读一致见 §1；冻结 `冻结错误=""`、验收通过见 §2）。

## 4. 窗格复查原文（真写后独立复查）

命令：`node D:/硅基公司/共享/公共库/金山表/冻结命令行.js --doc cmu9WVT7NXtK --sheet 工作表1 --查`（退出码 0；全文存 `runtime/冻结首真写验收-ERP-窗格复查-20261210.log`）

```
[查]「工作表1」frozen=true frozenNoSplit=true paneInfo.cellLeftTop={"row":1,"col":0} wndPos.top=1 —— 真·只冻首行（row=1,col=0）
[查]窗格原文：{"frozen":true,"frozenNoSplit":true,"paneInfo":{"activePane":1,"cellLeftTop":{"row":1,"col":0},"wndPos":{"left":0,"top":1}},"wndPos":null,"topCellLeftTop":{"col":0,"row":0},"visibleLT":{"row":0,"col":0},"活ActiveCell":{"row":1,"col":0},"activeCell":{"row":1,"col":0},"selection":"[object Object]","键们":["activeCell","selection","showFormula","showGridLines","showRowColumnHeader","frozen","showZero","showError","defaultColor","showOutLines","frozenNoSplit","slv","hasPaneInfo","icvHdr","zoomSLV","zoomNormal","rightToLeft","cellLeftTop","paneInfo","internalDisableFrozen"]}
```

判定：pane 仍 `row=1,col=0`、`frozenNoSplit=true` ✓

## 5. 卡点

无阻塞卡点。球在木婉清手里（回执验收）；**不需要老板操作**。
