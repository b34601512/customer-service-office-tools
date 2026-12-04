## W20 收尾：代码侧最后 6 处已清（09 号 + 23 号）

提交 `502ada373`，6 文件（+78/−12）。

- `探域表格定点更新.cjs`：两处 `confirmation !== '「确认口令」'` → `!== readDeleteConfirmPassword()`，仍须严格相等才放行；口令来自本机 `project-config/删除确认.local.json` 的 `确认口令`，可用 `TANYU_DELETE_PW` / `TANYU_DELETE_PW_FILE` 覆盖；缺失/坏 JSON/空字段都报错并说明怎么配，不放行。
- `探域表格删除.test.js`：fixture 改假口令，配置指向临时文件；新增「配对放行 / 改错拒绝 / 缺配置报错」断言。
- `782-生成旧行删除计划.cjs`：产出 JSON 不再写口令（`confirmation: '已确认（日志见回执）'`），注释改为「回复过确认口令（不落盘）」。
- `删重复卡并统一.cjs`、`D-81分类.cjs`：只删注释里的值，保留原意。
- `23…/工具/任务书.mjs`：不再 `includes("「确认口令」")`，改从 `WANQING_CONFIRM_PW` 或本机 `runtime/config/确认口令.local.json` 读；判据语义不变；读不到不抛错、按未确认处理并打印提示。

配置文件均被 `.gitignore` 覆盖（`*.local.json`、`**/runtime/**/*.json`），值未打印、未入库。

### 复扫

```
$ rg -P -n "(?<!\d)「确认口令」(?!\d)" --glob '!node_modules' --glob '!*.log' --glob '!nul'
（无输出，exit=1）
```

原样命令（不加 `!nul`）也只有 4 条 Windows 保留名 `nul` 文件的 `os error 1`，0 命中；已逐个读取确认不含口令。

### 测试

`node --test 测试/探域表格删除.test.js`

```
ℹ tests 17
ℹ pass 17
ℹ fail 0
```

（原 15 条，新增 2 条；两个文件 `node --check` OK）

782 干跑（临时目录，未覆盖历史计划）：旧行 34、保留 761，产出确认字段不含口令。

任务书.mjs 干跑：带口令样本 → 命中「口令」；不带 → 不命中；配置缺失 → 打印提示、判未确认、不中断。

回执：`D:/桌面/木婉清/记录/子代理-任务/2026-12-04/W20-回执.md`
