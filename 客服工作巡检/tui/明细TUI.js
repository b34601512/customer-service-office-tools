// 通用「单项明细 TUI」——巡检清单里每一项都要有能点开的明细画面（黎路遥 2026-12-02 14:1x）
//
// 为什么要做成通用组件：ERP/补差/改单/交接表 这四项都没有自己的 TUI，只有一份 runtime json。
//   给每项复制一份 TUI 代码，改一次要改四处，半年后必然不一致。
//   所以明细页只写这一份，各项目目录里放 3 行薄封装（tui/明细.js）调这里，传自己那份数据源。
//
// 数据真源：各专项跑批自己落的 runtime json。这里不重算、不猜、不补——
//   今天没落文件就照实说「今天还没生成」，绝不拿昨天的冒充今天。
const fs = require("node:fs");
const path = require("node:path");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const { 着色 } = require(path.join(共享, "ansi.js"));
const { 显示宽度, 截断 } = require(path.join(共享, "width.js"));
const { 造弹窗, 叠加弹窗 } = require("./弹窗");
const 写弹窗 = require("./写弹窗");
const 粘贴 = require("./粘贴");
const 独立小窗 = require("./独立小窗");
const { 单行 } = require("./文本");
const 单据备注 = require("./单据备注");
const { 状态色 } = require("./颜色");
const 项详情 = require("./项详情");
const 重跑 = require("./重跑");
const 重跑命令 = require("./重跑命令");
const 新鲜度引擎 = require("./新鲜度引擎");
const 新鲜度弹窗 = require("./新鲜度弹窗");

const 线 = { 横: "─", 竖: "│", 上左: "┌", 上中: "┬", 上右: "┐", 左中: "├", 中: "┼", 右中: "┤", 下左: "└", 下中: "┴", 下右: "┘" };

function 空格(对齐, 补) {
  if (补 <= 0) return { 左: 0, 右: 0 };
  const 左 = 对齐 === "right" ? 补 : 对齐 === "center" ? Math.floor(补 / 2) : 0;
  return { 左, 右: 补 - 左 };
}

/** 一格里不截断就补到宽度；超宽按列宽截断（表格线才不会歪） */
function 格(值, 宽, 对齐 = "left") {
  const 原 = String(值 ?? "").replace(/\s+/g, " ").trim();
  const 文 = 显示宽度(原) > 宽 ? 截断(原, 宽) : 原;
  const { 左, 右 } = 空格(对齐, 宽 - 显示宽度(文));
  return " ".repeat(左) + 文 + " ".repeat(右);
}

function 横线(列宽们, 左, 中, 右) {
  return 左 + 列宽们.map((w) => 线.横.repeat(w + 2)).join(中) + 右;
}

function 表格行(列宽们, 单元们) {
  return 线.竖 + 单元们.map((c, i) => " " + 格(c.文 ?? c, 列宽们[i], c.对齐) + " ").join(线.竖) + 线.竖;
}

/** 按窗口宽度重算列宽：先按定义宽，超了就按比例削（不低于 6） */
function 算列宽(定义们, 总宽) {
  const 可用 = Math.max(30, 总宽 - 2) - (定义们.length + 1) - 定义们.length * 2;
  const 合计 = 定义们.reduce((s, x) => s + x, 0);
  if (合计 <= 可用) {
    // 有富余就全给最后一列，让右边框贴到窗口右边（否则只占半屏，看着像没画完）
    const 宽们 = 定义们.slice();
    宽们[宽们.length - 1] += 可用 - 合计;
    return 宽们;
  }
  const 比 = 可用 / 合计;
  return 定义们.map((w) => Math.max(6, Math.floor(w * 比)));
}

// ── 单据备注（issue #902(b)） ──────────────────────────────────────
// 明细页里「某张单」的往来。首页项级备注已删（2026-12-10，问题改记 GitHub issue）；这份按「项编号+单号」存，保留原样。
// 面板高度固定算法：渲染和按键两处共用，否则滚到底会多滚/少滚。
function 面板高(app, 行数) {
  return Math.min(行数, Math.max(3, Math.min(9, app.contentHeight - 14)));
}

/** 备注面板的完整行数（彩色串）；渲染再按 面板高 切片 */
function 备注面板行(条, 单号, 宽) {
  const 色 = 条.状态 === "已关" ? 状态色.完成 : 条.状态 === "已答" ? 状态色.进行中 : 状态色.待办;
  const 行们 = [];
  行们.push("  " + 着色(`── 单据备注 · ${单号} ──`, "brightCyan"));
  行们.push("  " + 着色(`状态 ${条.状态 || "开"}　写于 ${条.写于 || ""}`, 色));
  行们.push("  " + 着色("我写的：", "brightYellow") + 着色(截断(单行(条.文本 || ""), Math.max(8, 宽 - 14)), "brightWhite"));
  const 对话 = Array.isArray(条.对话) ? 条.对话 : [];
  if (对话.length) {
    行们.push("  " + 着色("往来：", "brightCyan"));
    for (const 句 of 对话) {
      行们.push(
        "    " +
          着色(`${句.谁 || ""} ${句.时 || ""}：`, 句.谁 === "木婉清" ? 状态色.完成 : 状态色.待办) +
          着色(截断(单行(句.文本 || ""), Math.max(8, 宽 - 20)), "brightWhite"),
      );
    }
  } else {
    行们.push("  " + 着色("（还没有往来）", "white"));
  }
  行们.push("  " + 着色("↑↓ 翻看　v/Esc 收起", "white"));
  return 行们;
}

/** 存单据备注：写备注弹窗 Enter 时调（落盘仍走 单据备注.设，格式/位置不变），返回提示语 */
function 存单据备注(app, 项编号, 单号, 正文) {
  const 保住 = 单据备注.设(项编号, 单号, 正文);
  if (app.单据看) app.单据看 = { ...app.单据看, 滚: 0 };
  const 话 = 保住 ? `备注已存：${单号}` : `已清空 ${单号} 的备注`;
  app.明细提示 = 话;
  return 话;
}

/** 单据备注的内联写弹窗（#911）：不再起外部编辑器，就在这块画布上盖一层 */
function 开单据写(app, 项编号, 单号, 项名, 原文本) {
  app.单据写 = 写弹窗.开({
    名: 单号,
    标题: "写单据备注",
    原文本,
    存: (正文) => 存单据备注(app, 项编号, 单号, 正文),
    小窗: () => 独立小窗.起单(项编号, 单号, 项名),
  });
  app.明细提示 = "";
  return app.单据写;
}

function 画单据写(app) {
  const 窗 = 造弹窗(app.columns);
  return 写弹窗.画整窗(app.单据写, 窗);
}

/** 页面上实际有哪些列（#906：找不到单号列时要把实际列名说出来，别只说「没有」） */
function 实际列名们(数) {
  const 头们 = 数 && Array.isArray(数.列头) ? 数.列头 : [];
  return 头们.map((h) => (h && h.文 !== undefined ? h.文 : h)).filter((x) => String(x ?? "").trim());
}

/** 分段数据把所有段的行拉平；没有分段就是原来的 数.行们 */
function 全行们(数) {
  if (数 && Array.isArray(数.段们) && 数.段们.length) {
    return 数.段们.flatMap((段) => (Array.isArray(段.行们) ? 段.行们 : []));
  }
  return 数 && Array.isArray(数.行们) ? 数.行们 : [];
}

// 老板 2026-12-07 10:44 截图：明细页按 F5 提示「已重读」，源文件时间还是 09:15——
//   因为 F5 原来只重读本地旧 JSON，根本没去后台拿新数据。
// 现在分两档（命令登记表唯一真源在 tui/重跑命令.js）：
//   · 4/5 号是接口级只读（AirScript 秒级）→ F5 直接后台重跑拉最新数据；
//   · 其余项要开浏览器/登录态，F5 仍只重读本地（但把「源文件+时间」写进提示），实时重跑走 F6。
// 2026-12-10 老板令删 ERP 详情页后本页不再服务 3 号：3 号今早刚加进本集合的专属分支随页一并删净，
//   金山实时重读改由首页 F6（重跑命令登记金山读取器）承担。
// 2026-12-10 老板令删天猫申诉（17）详情页后，总看板也不再经打开项进本页服务 17 号：
//   本文件原就没有 17 号专属分支（17 的列/旗色口径在 项详情.来源表["17"] 数据层），
//   这里的通用表格/翻页/选行渲染保留给独立明细窗与直构调用，17 号可达性由总看板短路切断。
const 秒级项 = new Set([4, 5]);

/** 这一页是第几项（数据自带编号优先，其次配置里写死的） */
function 取项编号(数, 配置) {
  const 号 = 数 && 数.编号 !== undefined && 数.编号 !== null ? 数.编号 : 配置 && 配置.单据编号;
  const 值 = Number(号);
  return Number.isFinite(值) ? 值 : null;
}

/** 实时重跑：后台跑该项登记的只读命令 → 重读最新 JSON → 刷新明细页。返回 true＝按键已消费。 */
function 实时重跑(app, 号, 项名) {
  if (app.实时中) {
    app.明细提示 = `正在实时拉取 ${app.实时中.名}…等它回来再按 F5`;
    app.requestRender();
    return true;
  }
  const 问题 = 重跑命令.脚本问题(号);
  if (问题) {
    app.明细提示 = `实时刷新不了：${问题}`;
    app.requestRender();
    return true;
  }
  app.实时中 = { 编号: 号, 名: 项名 };
  app.明细提示 = "正在实时拉取最新数据…（后台重跑只读脚本，跑完自动刷新）";
  app.requestRender();
  重跑.重跑一项(号, (结果) => {
    app.实时中 = null;
    if (!结果 || !结果.好) {
      app.明细提示 = 重跑.结果提示(项名, 结果);
      app.requestRender();
      return;
    }
    // 直接重读该项今天的 runtime 最新文件（唯一真源）；不走调用方可能持有的旧快照
    let 新 = null;
    try {
      新 = 项详情.取详情(号);
    } catch (错) {
      app.明细提示 = `已重跑但重读明细失败：${(错 && 错.message) || 错}`;
      app.requestRender();
      return;
    }
    // 总看板里 取数据() 读的是 app.详情 快照，这里一并换掉；全表模式保持原样
    const 全表开 = Boolean(app.详情全表);
    app.详情 = 全表开 && 新.全表 ? 新.全表 : 新;
    app.详情未完结 = 全表开 && 新.全表 ? 新 : null;
    app.详情全表 = Boolean(全表开 && 新.全表);
    app.选中 = 0;
    app.单据看 = null;
    新鲜度引擎.清缓存(); // #926：刚拉到新数据，清扫描快照再渲染
    const 源时 = 新.时间 ? new Date(新.时间).toLocaleString("sv-SE") : "";
    const 源 = 新.文件 ? `最新源 ${新.文件}${源时 ? " " + 源时 : ""}` : `数据时间 ${源时 || "无"}`;
    app.明细提示 = `已实时刷新：${新.标题 || 项名}（${源}）`;
    app.requestRender();
  });
  return true;
}

function 造明细页(配置) {
  const { 标题, 取数据, 群通知 } = 配置;
  // issue #906：单号列按候选列名从**这份数据的列头**里认（改单表/补差表/交接表叫法不同），
  //   不再靠调用方把列名写死在配置里——数据换列名，按键就该跟着认到新列。
  return {
    key: "明细",
    title: "明细",
    render(app) {
      const 数 = 取数据();
      const 可全表 = Boolean(数 && (数.全表 === true || 数.全表));
      const 号 = 取项编号(数, 配置);
      const 拿新键 = 秒级项.has(号) ? "F5 实时刷新" : "F5 重读本地　F6 实时重跑";
      const 新鲜度行 = 号 !== null ? "  " + 新鲜度引擎.渲染新鲜度条(号, 数 && 数.时间) : "";
      if (!数 || !数.列头 || !数.列头.length) {
        const 离线 = Boolean(数 && 数.只有离线);
        const 空行们 = [
          "",
          "  " + 着色(标题, "brightWhite") + (离线 ? 着色("　无在线结果", 状态色.失败) : ""),
          ...(新鲜度行 ? [新鲜度行] : []),
          "",
          "  " + 着色(数 && 数.说明 ? 数.说明 : "没有明细数据", 离线 ? 状态色.失败 : 状态色.待办),
          "",
          "  " + 着色(`↑↓ 选行　${拿新键}　F11/T 设自动刷新　Esc 返回`, "white"),
        ];
        if (!app.自动刷新弹窗) return 空行们;
        const 底 = 空行们.slice();
        const 高 = Math.max(底.length, Number(app.contentHeight) || 0);
        while (底.length < 高) 底.push("");
        return 叠加弹窗(底, 新鲜度弹窗.画(app.自动刷新弹窗, app.columns), app.columns);
      }
      const 定义 = 数.列头.map((h) => h.宽 || 10);
      const 列宽们 = 算列宽(定义, app.columns);
      const 行 = [];
      行.push("");
      const 计数 = 数.只有离线 ? "无在线结果" : 数.计数文 || `${(数.行们 || []).length} 行`;
      行.push("  " + 着色(标题, "brightWhite") + 着色(`　${计数}`, "white"));
      if (数.文件) {
        行.push("  " + 着色(`源：${数.文件}${数.时间 ? "　" + 数.时间.toLocaleString("sv-SE") : ""}`, "white"));
      }
      if (新鲜度行) 行.push(新鲜度行);
      if (数.来源注) {
        // issue #898：表/读表通道不写出来，离线测试数据会被当成在线结果看。
        行.push("  " + 着色(`数据口径　${数.来源注}`, 数.来源警告 ? "brightYellow" : "white"));
      }
      let 通知文案 = "";
      let 通知好 = false;
      let 通知标 = "群通知";
      let 通知中性 = false;
      if (typeof 群通知 === "function") {
        // 老板 2026-12-02 14:5x：「改单表 2 单，页面上没看到群里通知售前处理」
        // 通知记录只认发消息台账（退出码 0 才算发成功），没发就直说没发。
        try {
          // 把明细本身传进去：文案要拿「本轮几行 + 数据时间」判这条通知是不是上一轮的（#898）。
          const 得 = 群通知(数);
          通知文案 = 得 && 得.文 ? 得.文 : "";
          通知好 = Boolean(得 && 得.好);
          // 2026-12-07：补差表按红线「只报老板」不查发消息台账，只需一句口径说明：
          //   标为空就不拼「群通知」四字，中性＝白字，不亮红让人以为漏发了。
          if (得 && typeof 得.标 === "string") 通知标 = 得.标;
          通知中性 = Boolean(得 && 得.中性);
        } catch (错) {
          通知文案 = "群通知状态读不到：" + ((错 && 错.message) || 错);
        }
        if (通知文案) {
          // 0 行时这条只是“上一轮通知过”的交代，不需要红字报警。
          const 色 = 通知中性 ? "white" : 全行们(数).length === 0 ? "white" : 通知好 ? "brightGreen" : "brightRed";
          行.push("  " + 着色((通知标 ? 通知标 + "　" : "") + 通知文案, 色));
        }
      }
      // 表格边框/表头先画；分段标题插在行之间。#923/#924：3/4 号已是单列表，分段标题留空＝不渲染分组头。
      行.push("  " + 横线(列宽们, 线.上左, 线.上中, 线.上右));
      行.push("  " + 表格行(列宽们, 数.列头.map((h) => ({ 文: h.文, 对齐: h.对齐 || "left" }))));
      行.push("  " + 横线(列宽们, 线.左中, 线.中, 线.右中));

      const 段们 = Array.isArray(数.段们) && 数.段们.length ? 数.段们 : null;
      const 平行们 = 全行们(数);
      const 展示 = [];
      if (段们) {
        let 全局号 = 0;
        for (const 段 of 段们) {
          if (段.标题) 展示.push({ 类型: "段", 标题: 段.标题 });
          for (const [i, 行值] of (段.行们 || []).entries()) {
            展示.push({ 类型: "行", 全局号, 单元们: 行值, 色: (段.行色们 || [])[i] || "" });
            全局号 += 1;
          }
        }
      } else {
        for (let i = 0; i < 平行们.length; i += 1) 展示.push({ 类型: "行", 全局号: i, 单元们: 平行们[i], 色: "" });
      }
      const 总 = 平行们.length;
      const 选中 = Math.min(app.选中 || 0, Math.max(0, 总 - 1));

      // ── 单据备注：选中行是哪张单、有没有备注；面板展开时占底部若干行 ──
      const 单号列 = 单据备注.找单号列(数.列头);
      const 单号格 = 单号列 >= 0 ? 平行们[选中] : null;
      const 单号 = 单号列 >= 0 && 单号格 ? String((单号格.文 !== undefined ? 单号格.文 : 单号格[单号列]) ?? "").trim() : "";
      const 项编号 = 数.编号 !== undefined ? 数.编号 : 配置.单据编号;
      // #915（老板 11:07 备注）：明细页要能一眼看到哪张单有备注（如「客服已安排回访」）。
      //   只加显示前缀，不动数据/列宽/单号查找；备注表只读一次，避免每行读文件。
      const 备注表 = 单据备注.读();
      const 行有备注 = (行值) => {
        if (单号列 < 0 || 项编号 === undefined || !Array.isArray(行值)) return false;
        const 格 = 行值[单号列];
        const 号 = String((格 && typeof 格 === "object" && "文" in 格 ? 格.文 : 格) ?? "").trim();
        if (!号) return false;
        return Boolean(备注表[单据备注.键(项编号, 号)]);
      };
      // #926：当前条直接用本帧已读的 备注表，不再为它重读一遍文件（同一份真源、同一帧快照）
      const 当前条 = 单号 && 项编号 !== undefined ? 备注表[单据备注.键(项编号, 单号)] || null : null;
      const 看 = app.单据看 && app.单据看.单号 === 单号 ? app.单据看 : null;
      let 面板们 = [];
      if (看 && 当前条) {
        const 全部 = 备注面板行(当前条, 单号, app.columns);
        const 高 = 面板高(app, 全部.length);
        const 最上 = Math.max(0, 全部.length - 高);
        const 起 = Math.max(0, Math.min(看.滚 || 0, 最上));
        面板们 = 全部.slice(起, 起 + 高);
      }
      const 单据行 = 单号列 >= 0 && 平行们.length ? 1 : 0;
      const 提示行 = app.明细提示 ? 1 : 0;
      const 提示们 = Array.isArray(数.提示们) ? 数.提示们 : [];

      // 表头 + 尾部都占高度，可视行数按实际行算，不然底部“为什么空”会被裁掉。
      const 头行数 = 行.length;
      const 尾行数 = 2 + (数.说明 ? 1 : 0) + 提示们.length + 面板们.length + 单据行 + 提示行;
      let 可视 = Math.max(3, app.contentHeight - 头行数 - 尾行数);
      // 页码行本身也占一行：只行了才留，不够就再让一行（不然最后一行提示被截掉）
      if (展示.length > 可视) 可视 = Math.max(3, 可视 - 1);
      let 起 = 0;
      if (展示.length > 可视) {
        const 锚 = 展示.findIndex((x) => x.类型 === "行" && x.全局号 === 选中);
        起 = Math.max(0, Math.min((锚 >= 0 ? 锚 : 0) - Math.floor(可视 / 2), 展示.length - 可视));
      }
      for (const 项 of 展示.slice(起, 起 + 可视)) {
        if (项.类型 === "段") {
          行.push("  " + 着色(`── ${项.标题} ──`, 状态色.待办));
          continue;
        }
        const 单元们 = 项.单元们.map((c, i) => {
          if (i !== 单号列 || !行有备注(项.单元们)) return c;
          const 原 = c && typeof c === "object" && "文" in c ? c.文 : c;
          const 文 = "✎ " + String(原 ?? "");
          return c && typeof c === "object" && "文" in c ? { ...c, 文 } : 文;
        });
        const 行文 = "  " + 表格行(列宽们, 单元们);
        // 选中行：先纯文铺满到窗口宽，再整行反色——带颜色的单元直接反色会被段内 ANSI 重置打碎
        if (项.全局号 === 选中) 行.push(着色(行文 + " ".repeat(Math.max(0, app.columns - 1 - 显示宽度(行文))), "reverse"));
        else 行.push(项.色 ? 着色(行文, 项.色) : 行文);
      }
      行.push("  " + 横线(列宽们, 线.下左, 线.下中, 线.下右));
      if (数.说明) 行.push("  " + 着色(数.说明, 状态色.待办));
      for (const 提 of 提示们) 行.push("  " + 着色(提, 状态色.待办));
      for (const 面板行 of 面板们) 行.push(面板行);
      if (展示.length > 可视) {
        const 显行们 = 展示.slice(起, 起 + 可视).filter((x) => x.类型 === "行");
        const 首 = 显行们.length ? 显行们[0].全局号 : 0;
        const 末 = 显行们.length ? 显行们[显行们.length - 1].全局号 : 0;
        行.push("  " + 着色(`第 ${首 + 1}~${末 + 1} 行 / 共 ${总} 行`, "white"));
      }
      if (单据行) {
        if (!单号) {
          行.push("  " + 着色("这一行没有单号，写不了单据备注", "brightYellow"));
        } else {
          const 备注语 = 当前条
            ? 着色(`✎ 有备注（${当前条.状态 || "开"} ${当前条.写于 || ""}）`, 当前条.状态 === "已关" ? 状态色.完成 : 状态色.待办)
            : 着色("没有备注", "white");
          行.push("  " + 着色(`选中 ${单号}：`, "brightWhite") + 备注语 + 着色("　F3 看往来　F2 写备注　F10 清备注", "white"));
        }
      }
      if (app.明细提示) 行.push("  " + 着色(截断(String(app.明细提示), Math.max(20, app.columns - 4)), /失败|没存上|写不了|错/.test(String(app.明细提示)) ? 状态色.失败 : 状态色.完成));
      const 全表提示 = 可全表 ? `　Tab ${数.全表 === true ? "未完结" : "全表"}` : "";
      行.push("  " + 着色(`↑↓ 选行　PgUp/PgDn 翻页　${拿新键}　F11/T 设自动刷新${单号列 >= 0 ? "　F2 写备注　F3 看往来　F10 清备注" : ""}${全表提示}　Esc 返回`, "white"));
      // 写单据备注弹窗或自动刷新设置弹窗：盖在本页内容上。
      const 盖层 = app.自动刷新弹窗
        ? 新鲜度弹窗.画(app.自动刷新弹窗, app.columns)
        : app.单据写
          ? 画单据写(app)
          : null;
      if (!盖层) return 行;
      const 底 = 行.slice();
      const 高 = Math.max(底.length, Number(app.contentHeight) || 0);
      while (底.length < 高) 底.push("");
      return 叠加弹窗(底, 盖层, app.columns);
    },
    handleKey(键, app) {
      const 数 = 取数据();
      // 交接跟进表：老板要能看到表格里已勾选的订单。Tab 在「未完结」与「全表」间切换，
      // 全表原样来自 03号 导出的 matrix，不在 TUI 里重算。
      if (键 === "tab" && 数 && (数.全表 === true || 数.全表)) {
        if (数.全表 === true) {
          app.详情 = app.详情未完结 || null;
          app.详情未完结 = null;
          app.详情全表 = false;
          app.明细提示 = "已切回未完结";
        } else {
          app.详情未完结 = 数;
          app.详情 = 数.全表;
          app.详情全表 = true;
          app.明细提示 = "已切到全表：含 ☑ 已完结";
        }
        app.选中 = 0;
        app.单据看 = null;
        app.单据写 = null;
        app.requestRender();
        return true;
      }
      const 平行们 = 全行们(数);
      const 总 = 平行们.length;
      const 步 = Math.max(3, app.contentHeight - 7);

      // 自动刷新设置弹窗：键盘全归它
      if (app.自动刷新弹窗) {
        const 果 = 新鲜度弹窗.处理键(键, app.自动刷新弹窗);
        if (果.关了) app.自动刷新弹窗 = null;
        if (果.提示 !== undefined) app.明细提示 = 果.提示;
        app.requestRender();
        return true;
      }

      // 写单据备注弹窗开着：键盘全归它（#911）
      if (app.单据写) {
        const 果 = 写弹窗.处理键(键, app.单据写, {
          内宽: 造弹窗(app.columns).内宽,
          粘贴文本: app.粘贴文本,
        });
        if (果.关了) app.单据写 = null;
        if (果.提示 !== undefined) app.明细提示 = 果.提示;
        app.requestRender();
        return true;
      }

      // 单据备注面板打开时，按键归面板：↑↓ 翻看往来，Esc/v 收起；不穿透到行选择
      if (app.单据看) {
        if (键 === "escape" || 键 === "f3" || 键 === "v" || 键 === "enter" || 键 === "q") {
          app.单据看 = null;
          app.requestRender();
          return true;
        }
        const 面板步 = 键 === "pagedown" ? 5 : 键 === "pageup" ? -5 : 键 === "down" ? 1 : 键 === "up" ? -1 : 0;
        if (面板步) {
          const 条 = 单据备注.取(app.单据看.编号, app.单据看.单号);
          const 全部行 = 条 ? 备注面板行(条, app.单据看.单号, app.columns).length : 0;
          const 高 = 面板高(app, 全部行);
          const 最上 = Math.max(0, 全部行 - 高);
          app.单据看.滚 = Math.max(0, Math.min(最上, (app.单据看.滚 || 0) + 面板步));
          app.requestRender();
          return true;
        }
        return true;
      }

      // 单据备注：n 在弹窗里写（#911）、v 看往来（issue #902(b)）
      const 列 = 数 && Array.isArray(数.列头) ? 单据备注.找单号列(数.列头) : -1;
      if ((键 === "f2" || 键 === "n" || 键 === "f3" || 键 === "v" || 键 === "f10") && 列 < 0) {
        // 不能装作没看见按键（老板最恨「按了没反应」）；没认到列时要把实际列名说出来，
        //   否则老板看着「平台订单号」却被告知「没有单号列」，会以为程序瞎了（#906 两张截图）。
        const 实际 = 实际列名们(数);
        app.明细提示 = `这一项没有单号列，写不了单据备注；实际列：${实际.length ? 实际.join("、") : "（无列头）"}`;
        app.requestRender();
        return true;
      }
      if (键 === "f2" || 键 === "n" || 键 === "f3" || 键 === "v" || 键 === "f10") {
        const 选中 = Math.min(app.选中 || 0, Math.max(0, 总 - 1));
        const 格 = 平行们[选中];
        const 单号 = 格 ? String((格.文 !== undefined ? 格.文 : 格[列]) ?? "").trim() : "";
        const 项编号 = 数 && 数.编号 !== undefined ? 数.编号 : 配置.单据编号;
        if (!单号 || 项编号 === undefined) {
          app.明细提示 = "这一行没有单号，写不了单据备注";
          app.requestRender();
          return true;
        }
        if (键 === "f10") {
          const 条 = 单据备注.取(项编号, 单号);
          if (!条) {
            app.明细提示 = `单号 ${单号} 本来就没有备注`;
          } else {
            存单据备注(app, 项编号, 单号, "");
            app.明细提示 = `已一键清除 ${单号} 的备注`;
          }
          app.requestRender();
          return true;
        }
        if (键 === "f3" || 键 === "v") {
          const 条 = 单据备注.取(项编号, 单号);
          if (!条) {
            app.明细提示 = `单号 ${单号} 还没有备注（按 F2 写一条）`;
          } else {
            app.单据看 = { 编号: 项编号, 单号, 滚: 0 };
            app.明细提示 = "";
          }
          app.requestRender();
          return true;
        }
        const 原 = 单据备注.取(项编号, 单号);
        // #911：单据备注也在弹窗里直接写（不再起外部编辑器）
        开单据写(app, 项编号, 单号, 标题, (原 && 原.文本) || "");
        app.requestRender();
        return true;
      }

      if (键 === "up" || 键 === "down") {
        const 下 = (app.选中 || 0) + (键 === "down" ? 1 : -1);
        app.选中 = Math.max(0, Math.min(Math.max(0, 总 - 1), 下));
        app.requestRender();
        return true;
      }
      if (键 === "pageup" || 键 === "pagedown") {
        const 下 = (app.选中 || 0) + (键 === "pagedown" ? 步 : -步);
        app.选中 = Math.max(0, Math.min(Math.max(0, 总 - 1), 下));
        app.requestRender();
        return true;
      }
      const 号 = 取项编号(数, 配置);
      const 项名 = (数 && 数.标题) || 标题;
      if ((键 === "f11" || 键 === "t" || 键 === "T") && 号 !== null) {
        app.自动刷新弹窗 = 新鲜度弹窗.开({ 编号: 号, 项名 });
        app.requestRender();
        return true;
      }
      if (键 === "f5" || 键 === "r") {
        if (号 !== null) 新鲜度引擎.记已触发(号);
        新鲜度引擎.清缓存(); // #926：手动重读就清扫描快照，别拿旧 mtime 显示新鲜度
        // 4/5 号：F5 就是实时刷新（老板要的「按一下就拿到最新」，不用记第二个键）
        if (秒级项.has(号)) return 实时重跑(app, 号, 项名);
        // 其余项：本地重读可以，但必须把「重读的是哪份文件」说清楚，别再让人以为去后台抓了新的
        app.选中 = 0;
        app.单据看 = null;
        const 时 = 数 && 数.时间 ? new Date(数.时间).toLocaleString("sv-SE") : "无";
        app.明细提示 = `已重读本地：${项名}（源 ${(数 && 数.文件) || "无"} ${时}）——要抓后台最新数据按 F6`;
        app.requestRender();
        return true;
      }
      if (键 === "f6") return 实时重跑(app, 号, 项名);
      return false;
    },
  };
}

/** 起一个独立的明细 TUI 窗口（各项目 tui/明细.js 调这个） */
function 起明细TUI(配置) {
  const app = new TUI应用({
    title: 配置.标题,
    pages: [造明细页(配置)],
    onExit: () => process.exit(0),
  });
  // 粘贴整段进备注框（bracketed paste），不然多行中文会被拆成一个个 Enter
  粘贴.装(app);
  app.选中 = 0;
  app.start();
  return app;
}

/** 读目录里今天最新的、文件名带今天日期的 json（两种日期写法都认） */
function 今日json(目录, 前缀正则) {
  let 名们;
  try {
    名们 = fs.readdirSync(目录);
  } catch {
    return null;
  }
  const d = new Date();
  const 紧凑 = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  const 横线 = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const 命中 = 名们.filter((n) => 前缀正则.test(n) && (n.includes(紧凑) || n.includes(横线))).sort();
  if (!命中.length) return null;
  const 路径 = path.join(目录, 命中[命中.length - 1]);
  try {
    return { 路径, 文件: 命中[命中.length - 1], 数据: JSON.parse(fs.readFileSync(路径, "utf8")), 时间: fs.statSync(路径).mtime };
  } catch {
    return null;
  }
}

module.exports = { 起明细TUI, 造明细页, 今日json, 算列宽, 格 };
