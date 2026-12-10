# 核查回执 · 3317219256044017878 ERP 实际发了什么、能否升级检测

- 日期：2026-12-10（只读核查，未改代码、未写金山、未抓生产明细；为定级只读探查了 ERP 既有接口，字段值只留商品行，无令牌/收货信息）
- 结论一句话：**老板看得对——ERP 实际发的机器是未退款的 DH21-A1L（¥739），退款件 DD-Q1W（¥798）在活跃 ERP 单里行级已作废、`deliveredQty=0` 未发；现行程序判红「漏拦」是被表头粗状态误判。能升级，但数据分级定 B：行级明细不在现行落盘文件里，须按活跃单头 id 新增一步只读调 `data/item` 明细接口（9446 既有窗链现成）。**

---

## 1. 本单全证据

订单 `3317219256044017878`，店 `tmall2 / DEDAKJ旗舰店`。

### 1.1 售后镜像行（35 列，A–AI）

真源文件：`runtime/kdocs/金山备份-售后镜像-20261210-142819.json`（金山表回读备份，行 idx 248）；本地待写矩阵同行仅 Q 已归一短码，其余一致。

| 列 | 表头 | 值 |
|---|---|---|
| A | 平台 | 天猫 |
| B | 店铺 | tmall2 |
| C | 平台订单号 | 3317219256044017878 |
| D | 服务单号 | 296991948254558550 |
| E | 类型 | 仅退款 |
| F | 退款金额 | 798 |
| G | 实付 | 798 |
| H | 付款时间 | 2026-12-01 16:50:42 |
| I | 申请时间 | 2026-12-01 16:51:19 |
| J | 物流 | 未发货 |
| K | 售后状态 | 退款成功 |
| L | 剩余 | （空） |
| M | ERP作废 | 未作废 |
| N | ERP发货 | 全部发货 |
| O | 撕单 | 无记录 |
| P | 判定 | 漏拦 |
| Q | 动作 | 平台说未发货、ERP 已发货——马上查快递单号，能拦就拦（本地待写矩阵短码版：平台未发货马上查快递，能拦就拦） |
| R | 判定级别 | red |
| S | 漏检状态 | （空） |
| T | 判据 | （空） |
| U–W | 工单/跟进客服/通知方式 | （空） |
| X | 平台备注 | 88␣ |
| Y–AA | 审核/人工备注/人工状态 | （空） |
| AB | 数据时间 | 2026-12-10T05:21:18.136Z |
| AC | 检查日期 | 2026-12-10 |
| AD–AH | 待处理售后/待收货/待买家处理/待商家收货/待商家处理 | 10 / 10 / 5 / 24 / 24 |
| AI | 数据来源 | runtime/tmall/概览-tmall2.json |

### 1.2 退款货物行（`runtime/退款货物/退款货物-tmall-20261210.json`，checkedAt 13:59:38，行 idx 3）

```json
{"平台":"天猫","订单号":"3317219256044017878","店":"DEDAKJ旗舰店","退款状态":"退款成功","货态":"未发货",
 "ERP":"未作废/全部发货","撕单表":"无记录","备注":"88 ","金额":"￥798.00","实付":"￥798.00",
 "付款时间":"2026-12-01 16:50:42","申请时间":"2026-12-01 16:51:19",
 "判定":"漏拦","动作":"平台说未发货、ERP 已发货——马上查快递单号，能拦就拦","level":"red","金额关系":"等额"}
```

对应镜像列：P 判定=漏拦、Q 动作=长文（镜像归短码）、R 级别=red、T 判据=空（无备注语义字段时不填）、X 平台备注=`88 `。金额/子单层：退款 ¥798 ＝ 实付 ¥798 等额；退款子单 3 个（见 1.3），其中付费件 1 个 ¥798、赠品 0 元 2 个。

### 1.3 采单退款单子单明细（`runtime/退款货物/退款单-tmall2-20261210.json`，items[46]，全单字段）

聚合行：`refundId=296991948254558550, orderId=3317219256044017878, subOrderId=3317219256044072252, applyTime=2026-12-01 16:52:35, refundStatus=退款成功, amount=￥798.00, buyerActualFee=￥798.00, shipState=未发货, returnState="", logisticsText="商家发货 未发货", claimType="1", scenario="未发货退款", note="88 ", gridTab="1-4", statusGroup="退款成功", refundIds=[296991948254558550, 296990364760558550, 297017618977558550]`，`timeoutRemaining=""`。

其 `items[]` 三个子单：

| subOrderId（bizOrderId） | refundId | amount | buyerActualFee | applyTime | shipState | scenario |
|---|---|---|---|---|---|---|
| 3317219256044072252 | 296991948254558550 | ￥0.00 | ￥0.00 | 2026-12-01 16:52:35 | 未发货 | 未发货退款 |
| 3317219256044099897 | 296990364760558550 | ￥0.00 | ￥0.00 | 2026-12-01 16:52:35 | 未发货 | 未发货退款 |
| **3317219256044053888** | **297017618977558550** | **￥798.00** | **￥798.00** | **2026-12-01 16:51:19** | 未发货 | 未发货退款 |

要点：付费退款子单只有 `…053888`（¥798 制氧机）；另两单 0 元是赠品子单。采单落盘**没有商品名/SKU/规格/数量**（`采退款单-天猫.cjs` 的 `解析列表` 只取 disputeId/订单号/子单号/金额/物流/场景/备注）。

### 1.4 ERP 文件本单记录原文（`runtime/退款货物/erp-天猫-20261210.json`，orders[262]，24 字段全列）

```json
{"erpCode":"SO1045052857055","platformCode":"3317219256044017878","shopName":"dedakj旗舰店","cancel":false,
 "cancelState":"未作废","approve":true,"approveState":"已审核","assignState":2,"assignLabel":"全部配货",
 "deliveryState":2,"deliveryLabel":"全部发货","refund":0,"financeReject":0,"expressName":"顺丰速运","mailNo":"",
 "createDate":"2026-12-01 16:53:56","paytime":1796115042000,"sellerMemo":"88 ",
 "warehouseName":"深圳家用成品仓（怀化）","opState":0,"sysTradingState":null,
 "sysTradingStateDesc":"卖家已发货","platformTradingStateDesc":"卖家已发货","errorMsg":""}
```

文件头：`queriedAt=2026-12-10T05:59:08.411Z, store=erp1, orderCount=1172, foundCount=531, missingCount=641`。注意 `mailNo=""`（表头说全部发货却无运单号），`amount/payment` 等金额字段未被 `pickRow` 保留。

### 1.5 现判原文与判据链（判定代码哪一支、靠哪个 ERP 字段）

`src/tools/核查退款货物-天猫.cjs` · `内部判货物()` 未发货分支，逐条命中：

1. 退款状态含「退款成功」→ 不走蓝「退款进行中」；
2. `shipState=未发货` → `未发货=true` 进该分支；
3. `erp` 存在（按 orderId 查到文件里那行）→ 不走 ERP 无此单/秒退；
4. `erp.cancelState=未作废` → 不走「已作废→无需处理绿」；
5. `erp.deliveryLabel=全部发货`（由 `deliveryState=2` 经公共库 `erp-order-status.js` 的 `DELIVERY_LABEL` 映射）不含「未发货」→ **落分支末尾 return：判定「漏拦」、level=red、动作「平台说未发货、ERP 已发货——马上查快递单号，能拦就拦」**。

即现判只靠预聚合的表头字段 `cancelState + deliveryLabel/deliveryState`，与任何行级信息无关。后续层均未改判：金额关系 等额（无降级）；备注 `88` 纯数字，不进备注语义待复核清单（今日清单 0 单）、无覆盖记录（覆盖表仅 3 单，不含本单）；金额 ¥798 非 0 元，不走 0 元降级。镜像侧 `写金山售后镜像.cjs` 把货行 `ERP` 按 `/` 拆成 M=未作废、N=全部发货，P/Q/R 原样归一进表，T 因无 `备注语义` 字段而留空。

与 `规则/10` 第六节对照：现行链「未发货→ERP 是否作废；已发货→撕单表/备注拦截/物流」在本单实际走的是「未发货但 ERP 表头已发货→真漏红」，而行级明细证明退款件根本没出仓，属表头聚合误伤。

### 1.6 只读探查的 ERP 原始明细（定级证据，2026-12-10 经 9446 既有 ERP 窗）

**接口一（现行批量列表）** `POST /tc/trade/trade_order_header/data/list`（`dateType=1, platformCode=3317219256044017878`）：返回 `total=2` 两行头——活跃头 `SO1045052857055`（cancel=false, deliveryState=2）与作废头 `SO1045052300849`（cancel=true, deliveryState=0, cancelDate 2026-12-01 16:53:44）。原始行 170 字段，含 `goodsList`；但同一活跃头三轮返回的 `goodsList` 子集互不一致（第 1 轮回 {氧气袋4109079 已发1, 制氧机053888 已发0, 鼻氧管063070 已发2}；批量轮回 {DH21-A1L 已发1, 鼻氧管099897 作废, 氧气袋072252 作废}；复探轮回 {鼻氧管099897, 氧气袋072252, 制氧机053888} 全作废未发）。**结论：批量列表的 `goodsList` 对同平台双头订单存在明细子集串扰/不稳定，不能直接拿来升判。**

**接口二（单头详情，前端「商品明细」页签同接口）** `POST /tc/trade/trade_order_header/data/item`，body `{tradeOrderHeaderId: <头id>}`：返回单头全量对象，`tradeOrderDetailList` 6 行，两轮复探逐行一致。活跃头 `1045052857055` 明细（精简列：oid / itemSkuCode / itemSimpleName / qty / deliveredQty / deliveringQty / amount / cancel / refund / type）：

| oid（平台子单号） | itemSkuCode | itemSimpleName | qty | deliveredQty | deliveringQty | amount | cancel | refund | type |
|---|---|---|---|---|---|---|---|---|---|
| 3317219256044027060 | DH21-A1L-DEDAKJ | 家用制氧机DH21-A1L DEDAKJ | 1 | **1** | 1 | 739 | false | NoRefund | Item |
| 3317219256044099897 | BYG-DK-2m | 鼻氧管-DEDAKJ（2米\*透明） | 2 | 0 | 0 | 0 | **true** | RefundSuccess | PlatformGift |
| 3317219256044109079 | YQD-DK | 氧气袋(DEDAKJ） | 1 | 1 | 1 | 0 | false | NoRefund | PlatformGift |
| 3317219256044072252 | YQD-DK | 氧气袋(DEDAKJ） | 1 | 0 | 0 | 0 | **true** | RefundSuccess | PlatformGift |
| **3317219256044053888** | **DD-Q1W DEDAKJ** | **制氧机DD-Q1W DEDAKJ（1-9L）** | **1** | **0** | **0** | **798** | **true** | **RefundSuccess** | **Item** |
| 3317219256044063070 | BYG-DK-2m | 鼻氧管-DEDAKJ（2米\*透明） | 2 | 2 | 2 | 0 | false | NoRefund | PlatformGift |

作废头 `1045052300849` 同样 6 行（oid 集合相同、含其自有 detail id），全部 `deliveredQty=0`。字段全名备查：`id, pid, oid, skuId, itemId, itemName, itemSimpleName, itemSkuId, itemSkuCode, itemSkuName, platformItemName, platformSkuName, platformItemId, platformSkuId, qty, platformQty, deliveredQty, deliveringQty, price, amount, originPrice, cancel, refund, refundType, type, partDelivery`（列表口径）等；头侧另有 `tradeOrderStatusInfo{cancel, deliveryState, delivery, approve, assignState,...}`。

**与老板原话互证**：实际发出的是未退款的 DH21-A1L 机器（¥739，`deliveredQty=1`）+ 未退款赠品两行（氧气袋 4109079 ×1、鼻氧管 063070 ×2）；退款付费件 DD-Q1W（oid `…053888`，与采单付费子单一字不差）行级 `cancel=true, deliveredQty=0, refund=RefundSuccess`。表头 `deliveryState=2 全部发货`、`amount=739`、`qty=4` 都是对「未作废行」的聚合（739=739+0+0，qty=1+1+2），与退款件无关——这正是粗粒度误判的机理。另注意：被退款的赠品子单（072252/099897）也在明细里以作废行存在，与采单三子单 1:1 对齐；未退款赠品是另一组 oid（4109079/063070）。

---

## 2. ERP 数据可得性分级（定死：B 级）

**定级：B 级。** 现行落盘 ERP 文件只有表头（24 字段，`pickRow` 把原始 170 字段裁掉），行级明细必须新增一步只读抓取；好消息是接口与窗链都现成，无需新页面/新账号。

| 层 | 可得性 | 证据 |
|---|---|---|
| A1 现行落盘文件 `erp-天猫-20261210.json` | ✗ 无明细 | 本单 24 字段全列于 §1.4，无 goodsList/数量/SKU；全文件 531 单字段并集同为此 24 字段 |
| A2 现行批量接口 `…/data/list` 原始返回 | △ 有明细但不可靠 | 原始行含 `goodsList`（oid/itemSkuCode/itemSimpleName/qty/deliveredQty/deliveringQty/amount/price/cancel…），但本单同头三轮子集不一致（§1.6 接口一），且双头订单明细互相串扰。**不能定 A 直接用此字段升判**；单头订单是否稳定未逐单验证，不赌 |
| **B 按单头详情接口 `…/data/item`** | **✓ 可用（新增一步）** | `{tradeOrderHeaderId}` → `tradeOrderDetailList` 全量行，两轮一致；头 id 可由落盘 `erpCode` 去 `SO` 前缀派生（出版：SO1045052857055→1045052857055，施工时建议顺手在 `pickRow` 保留原始 `id` 字段免派生）。接口为 ERP 前端「商品明细」页签现用接口，9446 附着窗里直接可调 |

既有只读查单机制盘点（离明细差哪一步）：

- `补查ERP()`（`核查退款货物-天猫.cjs`）→ 公共库 `erp-order-status.js`：9446 端口附着复用 ERP 窗（`attachStoreBrowser`，无窗才用 msedge 拉起同 profile），`ensureOrderFrame` 到订单查询页，批量 `data/list`（chunk 200 × dateType 0/1/2）→ `pickRow` 精简落盘。表头状态这条链完整且在跑。
- 差的一步只有：**拿到活跃头 id 后按头调 `data/item` 取 `tradeOrderDetailList` 精简落盘**（每单一次 POST，窗内 fetch）。`data/tradeDetail` 的 `goodsList/tradeOrderDetailList` 实测为空（0 行），`data/detail_page` 按 `pid` 试探回 total=0（参数未定版），均不推荐；只认 `data/item`。
- 顺带发现的现行风险（施工须一并处理）：`erp-order-status.js` 按 platformCode **先到先得**去重（`if (!byPlatformCode.has(...))`）。同 platform 双头（作废头+活跃头）时谁先回谁进文件——本单落盘恰选活跃头，但换个批次若先回作废头，表头就会误判绿。明细层必须先做**活跃头选取**（cancel=false 优先；多活跃头则全取合并行），不能沿用 first-wins。

613 单量下抓取收窄（2026-12-10 产物实测 612 行：紫3/红3/橙0/蓝29/灰22/绿555；ERP 命中子集 531 头）：

- **逻辑使用范围（一期 V1，只介入「平台未发货」分支）**：退款成功 + 平台货态未发货 + ERP 有活跃头，共 219 单（其中已作废 151、ERP 无此单 61——这两类无明细可查/已有绿判，不抓）。真正需要明细翻判的收窄到 **7 单**：表头误伤面 4 单（`未作废/全部发货`：红 3 + 备注覆盖降灰 1）+ 紫色核对面 3 单（`未作废/未发货`，明细只留证与防矛盾升判）。量级为个位数/日，逐单调 `data/item`（7 次 POST）在 9446 窗内可控。
- 不扩面理由：其余分支（已发货有走件/已签收/已退货）的红/绿由物流走件、退货、拦截、撕单表等证据定性，退款件实发本就是预期状态，明细不改变判定语义；一期硬扩到 334 单「退款成功+ERP有单+未作废+非未发货」只增成本与误翻面。V2 待一期观察后再议（届时范围为紫/红/橙/灰中退款成功且活跃头非未发货者，当日仅 6 单量级）。
- 提速说明：明细抓取必须在既有 ERP 窗附着链内逐头做（无独立 HTTP 通道，登录态在 profile 里），与现行 `补查ERP` 同窗串行即可；7 单量级不需要新并发设计。

---

## 3. 比对口径设计（供裁决，不实施）

### 3.1 两侧标识与对齐键

| 侧 | 现有字段（落盘） | 可对齐键 |
|---|---|---|
| 采单退款子单 | `subOrderId`（bizOrderId，即平台子单号）、`refundId`、子单 `amount`、`buyerActualFee`、`applyTime`、`shipState`、`claimType/scenario`；**无商品名/SKU/规格/数量** | `subOrderId` |
| ERP 明细行 | `oid`（平台子单号）、`pid`（头 id）、`itemSkuCode`、`itemSkuName`、`itemSimpleName`、`platformItemName/SkuName`、`qty/platformQty`、`deliveredQty/deliveringQty`、`amount/price`、`cancel`（行作废）、`refund`（RefundSuccess/NoRefund）、`type`（Item/PlatformGift） | `oid` ≡ `subOrderId`，同值域 |

- **主键＝oid 精确相等**。本单付费退款子单 `…053888` 在活跃头明细中唯一命中且 `refund=RefundSuccess` 双证一致。比对对象限 `amount>0` 的付费退款子单（0 元赠品子单照样对齐展示，但不作翻转依据——与现行 0 元降级「赠品/分单没有货可追」口径一致；赠品行是否已发不构成漏拦）。
- **二级佐证（非主键）**：ERP 行自带 `refund=RefundSuccess` 与 `cancel=true`。oid 对上但 refund 标记不一致（如 oid 命中却标 NoRefund）→ 证据冲突，走灰，不硬翻。
- **名称绝不当键**：ERP `itemSimpleName=制氧机DD-Q1W DEDAKJ（1-9L）` vs `platformItemName=德国DEDAKJ制氧机…5升L[571655321757]`、`platformSkuName=院线款【9升可调+温润吸氧+5年核心质保】[6035025500172]`，简称/平台名/规格名三套文本互不一致且含营销词；退款侧又无名称可比。名称只作展示（「实发：品名×数」），对不齐时不靠模糊匹配凑，宁可回落粗判。
- **实发数量口径**：只认 `deliveredQty`（数值）。`deliveringQty` 不作已发证据（紫单列表样本中 deliveringQty=qty 与表头未发货并存，语义为在途/待发类中间量）。`deliveredQty>qty` 或非数字 → 数据异常，走冲突灰。

### 3.2 三态落法（对齐规则/10 第六节语义）

前置门槛：仅当「退款成功 + 平台未发货 + 活跃头明细非空 + 付费退款子单全部 oid 对齐成功」时明细层才介入；其余一律回落现行粗判（不降级）。

| 三态 | 判定条件 | 落法 |
|---|---|---|
| **不命中（实发全非退款件）** | 全部付费退款子单 oid 对齐且 `deliveredQty=0`（本单：DD-Q1W delivered 0、行作废），实发清单均落非退款行 | 未发货分支红（漏拦）→ **绿「无需处理（ERP实发不含退款件）」**，语义对齐现行「ERP 已作废→仓库不会发」绿：退款件确定没出仓，没有货可拦。判据/动作中列实发清单（如本单：家用制氧机DH21-A1L×1、氧气袋×1、鼻氧管×2）。紫（别发货）→ **维持紫**（退款件尚未发、防发提醒仍有效），仅附明细留证；表头未发货与行级实发若并存，在判据注明以行级为准。灰（备注覆盖降灰的未发货冲突单）→ 明细不命中硬证据消除冲突，可落绿，但覆盖理由必须留痕（见 §3.3） |
| **命中（退款件同时实发）** | 任一付费退款子单 oid 对齐且 `deliveredQty>0`（部分发 `0<delivered<qty` 同归此态，判据注明已发数量） | 红维持红漏拦，判据附「退款件⟨品名⟩已发×N/共M」。紫→建议升红（行级已发推翻表头未发货，硬证据优先），此分歧点请裁决（备选：降灰待核）；金额异常层（退款>实付）仍先行降灰，明细不越过该层 |
| **无明细/对不齐（回落不降级）** | `data/item` 调用失败或明细为空、活跃头不明（无非作废头/多活跃头 oid 集合冲突）、付费子单 oid 无一命中且明细无 RefundSuccess 行、deliveredQty 非数字 | **回落现行粗状态判定原文**（红仍红、紫仍紫、灰仍灰），只在退款货物行留「ERP明细未取到/对不齐，回落表头判（deliveryLabel=…）」注记。绝不因「查不到明细」自动放行绿——读不到≠0 |
| （冲突子态） | 同 oid 多行 delivered 不一致、命中行 `cancel=true` 却 `deliveredQty>0`、oid 对上但 refund 标记打架、活跃双头结论相反 | **灰待核**，附冲突原文。守规则/10 红线：证据打架降待核，不许挑一边硬判 |

### 3.3 与现有两层（金额关系、备注语义覆盖）的先后

现行序：货物规则 → 金额异常/部分退款 → 备注语义覆盖（覆盖可改 level，但判读人须守「冲突只能降待核、不许凭备注放行绿」）。明细层建议插在**货物规则之后、金额层之前**作为新的硬证据层，并加一道夹紧：

- 明细命中已发（硬红证据）时，覆盖结论若为绿 → 夹紧为灰待核（备注不得盖过行级实发）；
- 明细不命中已发（硬绿证据）时，覆盖的红/灰不得再顶红，level 从明细绿，覆盖理由仍原文进判据留痕；
- 无明细回落时，两层行为与现行完全一致（零回归）。

另：0 元降级（整单 amount=0→绿）不受明细层影响；明细比对只认付费子单，赠品子单 delivered 与否不进翻转条件。

---

## 4. 展示落点建议（35 列契约一句话结论）

**一句话：不动 35 列列序、不动 M/N 值域（N 保持「全部发货」纯状态以便筛选），实发明细进退款货物行新字段 + 镜像 T「判据」文本引用；Q 动作复用既有短码「无需处理」不扩词表。**

- 退款货物 JSON 行新增两字段（本地真源）：
  - `ERP实发明细`：精简数组，如 `[{oid:"3317219256044053888",skuCode:"DD-Q1W DEDAKJ",simpleName:"制氧机DD-Q1W DEDAKJ（1-9L）",qty:1,deliveredQty:0,amount:798,cancel:true,refund:"RefundSuccess",type:"Item"}, …全活跃行]`（只留比对/展示所需列，不落收货人等无关字段）；
  - `ERP实发结论`：人读文本，如 `退款件 制氧机DD-Q1W DEDAKJ（1-9L） 未发×0/1（行作废）；实发：家用制氧机DH21-A1L DEDAKJ×1、氧气袋(DEDAKJ）×1、鼻氧管-DEDAKJ（2米*透明）×2（活跃头 SO1045052857055）`。MD 产物同步一行。
- 镜像 T「判据」：追加 `ERP实发：<ERP实发结论>`（与现有「备注语义：…」进 T 的先例同路；本单 T 现为空，无冲突）。P 判定随新结论改写（如「无需处理（ERP实发不含退款件）」）、R=green；Q 短码归一到既有「无需处理」，避免动 11 类短码词表与 `归一动作短码` 的锁死测试。
- 不推荐把实发文本扩进 N 列（`全部发货（实发：…）`）：N 现值域为发货状态枚举、需可筛选，塞变长文本会破坏筛选与 `货行.ERP` 按 `/` 拆 M/N 的既有拼法；明细归 T 引用 + 本地字段即可溯源。确需在表内一眼看实发全貌时，再议加列（AJ 起新列须同步 handler 与 35 列契约测试，代价另计）。

---

## 5. 施工量估计（一句话）

数据源与窗链已通（9446 附着 + `data/item` 按活跃头 id 只读查），施工＝公共库查单加明细模式并修活跃头选取、核查脚本未发货分支加明细三态层、镜像 T/Q 适配与测试，V1 只覆盖 7 单/日级候选，约 0.5–1 人日；主要坑是批量 `data/list` 的 `goodsList` 不可直接用（双头串扰实测在案）与 `deliveringQty` 不得作已发证据，须写进代码注释防后人踩。

---

## 附：探查留证（接口与字段名，不含令牌/收货信息）

- 接口：`POST /tc/trade/trade_order_header/data/list`（form，dateType 0/1/2 分批，现行工具同款）；`POST /tc/trade/trade_order_header/data/item`（form，body `tradeOrderHeaderId`）；试探未采用：`/data/tradeDetail`（goodsList 空）、`/data/detail_page`（pid 口径回 total=0）。
- 前端出处：订单查询页 JS（`trade-order-header.fe7dc3c0.js`）中 `data/item` 为商品明细页签取数口（`{tradeOrderHeaderId: id}`），`data/tradeDetail` 为订单头详情口（`{tid, dateType}`）。
- 本单关键实值已列于 §1.6；收货人/会员/电话等字段存在于原始返回，本回执未摘录。
