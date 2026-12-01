// 客服工作巡检·总看板 TUI —— 一张带网格线的总表：全局一眼看完，选中回车进那项的界面
//
// 形态（黎路遥 2026-12-01 定）：巡检全部走 TUI、不再出结论清单报表；
// 首页＝任务清单＋完成进度（只承担「全局感 + 跳转」），要细节就选中回车进对应专项 TUI。
// 界面对照只在 ./界面清单.js、进度取数只在 ./进度.js。只读：不跑巡检、不打勾、不发消息。
//
// 2026-12-01 三修（老板现场提）：① 灰字看不清 → 正文全亮白，只版权行留灰；
//   ② 光标只有半截 → 选中行补满整屏再反色（照 1号 TUI）；
//   ③ 窗口窄时表格溢出被切、底行提示还是框架默认文案 → 宽度自适应（窄了自动收列）＋行滚动＋页脚自己写。
const path = require("node:path");
const { spawn } = require("node:child_process");
const fs = require("node:fs");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const { 着色 } = require(path.join(共享, "ansi.js"));
const { 适配宽度, 显示宽度, 右侧补齐 } = require(path.join(共享, "width.js"));
const { 读总览, 今天 } = require("./读巡检单");
const { 取界面 } = require("./界面清单");
const { 取进度 } = require("./进度");
const 检测 = require("./检测");

const 起TUI = "D:/桌面/木婉清/工具/起TUI.cjs";
const 换行 = /\r?\n/;
const 线 = { 横: "─", 竖: "│", 上左: "┌", 上右: "┐", 下左: "└", 下右: "┘", 上中: "┬", 下中: "┴", 左中: "├", 右中: "┤", 中: "┼" };

// 起窗一律异步：spawnSync 等 WMI 起窗要 1~5 秒，同步跑界面就僵一次（2026-12-01 实测「按钮没反应」）
function 起一个(叫法, 回调) {
  const 子 = spawn(process.execPath, [起TUI, "--起", 叫法], { stdio: ["ignore", "pipe", "pipe"] });
  let 文本 = "";
  子.stdout.on("data", (d) => (文本 += d));
  子.stderr.on("data", (d) => (文本 += d));
  子.on("close", (码) => {
    const 行们 = 文本.split(换行).filter(Boolean);
    const 关键 = 行们.find((x) => /起好了|已经在跑|拦住|没起|✗|失败|没认出来/.test(x)) || 行们[行们.length - 1] || "(无输出)";
    if (typeof 回调 === "function") 回调({ 码, 话: 关键.trim() });
  });
  return { 码: null, 话: "已发出开窗请求…" };
}

// 列宽自适应：窄窗口先丢「时间」，再丢「进度」，任务名和结果各自缩到还能读的下限
function 算列宽(总宽) {
  const 表格宽 = Math.max(48, 总宽 - 2);
  const 界 = 8;
  const 号 = 4;
  const 标 = 3;
  const 有进度 = 表格宽 >= 112;
  const 有新鲜度 = 表格宽 >= 96;
  const 有结果 = 表格宽 >= 82;
  const 有界 = 表格宽 >= 64;
  // 表实际宽度 = Σ列宽 + 3×列数 + 1
  const 列数 = 3 + (有进度 ? 1 : 0) + (有新鲜度 ? 1 : 0) + (有结果 ? 1 : 0) + (有界 ? 1 : 0);
  const 余 = 表格宽 - (3 * 列数 + 1) - 标 - 号 - (有界 ? 界 : 0) - (有进度 ? 11 : 0) - (有新鲜度 ? 11 : 0);
  const 名 = Math.max(12, Math.min(26, 有结果 ? Math.floor(余 * 0.45) : 余));
  const 结果 = 有结果 ? Math.max(14, 余 - 名) : 0;
  return { 标, 号, 名, 进: 有进度 ? 11 : 0, 鲜: 有新鲜度 ? 11 : 0, 结果, 界: 有界 ? 界 : 0, 有进度, 有新鲜度, 有结果, 有界 };
}

function 横线(列宽们, 左, 中, 右) {
  return 左 + 列宽们.map((w) => 线.横.repeat(w + 2)).join(中) + 右;
}

function 居中(文, 宽) {
  const 差 = 宽 - 显示宽度(文);
  if (差 <= 0) return 文;
  const 左 = Math.floor(差 / 2);
  return " ".repeat(左) + 文 + " ".repeat(差 - 左);
}

function 单元纯文(单元, 宽) {
  const 原文 = 单元 && 单元.文 !== undefined ? 单元.文 : 单元 ?? "";
  const 文 = 适配宽度(原文, 宽);
  const 对齐 = (单元 && 单元.对齐) || "left";
  if (对齐 === "right") return 右侧补齐(文, 宽);
  if (对齐 === "center") return 居中(文, 宽);
  return 文;
}

function 表格行(列宽们, 单元们, 纯文 = false) {
  const 各段 = 单元们.map((c, i) => {
    const 内 = 单元纯文(c, 列宽们[i]);
    return " " + (纯文 || !c || !c.色 ? 内 : 着色(内, c.色)) + " ";
  });
  return 线.竖 + 各段.join(线.竖) + 线.竖;
}

function 分组行(列宽们, 标题, 进度, 全绿) {
  const 表宽 = 列宽们.reduce((和, w) => 和 + w + 2, 0) + 列宽们.length + 1;
  const 左 = `── ${标题} `;
  const 右 = ` ${进度} ──`;
  const 填 = Math.max(2, 表宽 - 4 - 显示宽度(左) - 显示宽度(右));
  return 线.竖 + " " + 着色(左, "brightWhite") + 线.横.repeat(填) + 着色(右, 全绿 ? "brightGreen" : "brightYellow") + " " + 线.竖;
}

function 造清单页() {
  return {
    key: "1",
    title: "巡检清单",
    onEnter(app) {
      app.总览 = 读总览();
      if (app.选中 === undefined) app.选中 = 0;
      if (app.提示 === undefined) app.提示 = "";
      预热(app);
    },
    footer() {
      return "↑↓ 选任务　回车 打开对应界面　r 重读　Ctrl+C 退出";
    },
    render(app) {
      const 总览 = app.总览 || 读总览();
      const 统 = 总览.统计;
      const 宽 = 算列宽(app.columns);
      const 列宽们 = [宽.标, 宽.号, 宽.名];
      if (宽.有进度) 列宽们.push(宽.进);
      if (宽.有新鲜度) 列宽们.push(宽.鲜);
      if (宽.有结果) 列宽们.push(宽.结果);
      if (宽.有界) 列宽们.push(宽.界);
      const 选中 = Math.min(app.选中 || 0, Math.max(0, 总览.明细.length - 1));
      // 数据是什么时候的：巡检单状态文件的更新时间（防止把旧结果当最新）
      const 新鲜 = (() => {
        const 缓 = 检测.读缓存();
        return 缓 ? 缓.项 : {};
      })();
      const 多久前 = (() => {
        try {
          return Math.round((Date.now() - fs.statSync(总览.状态文件).mtimeMs) / 60000);
        } catch {
          return null;
        }
      })();

      // 一人一张表：每个负责人自己一套表头/外框，中间空一行隔开（黎路遥 2026-12-01 15:5x 令）
      const 表头单元 = [
        { 文: "✓", 对齐: "center" },
        { 文: "号", 对齐: "right" },
        { 文: "任务" },
      ];
      if (宽.有进度) 表头单元.push({ 文: "进度", 对齐: "center" });
      if (宽.有新鲜度) 表头单元.push({ 文: "数据新鲜度", 对齐: "center" });
      if (宽.有结果) 表头单元.push({ 文: "今天结果（缩略）" });
      if (宽.有界) 表头单元.push({ 文: "明细", 对齐: "center" });

      const 表体 = [];
      let 序 = -1;
      for (const 块 of 总览.模块) {
        const 全绿 = 块.完成 === 块.总数;
        表体.push({
          类型: "标题",
          文本:
            "  " +
            着色(`${块.岗.replace(/^\d+\s*/, "")} · ${块.负责人}`, "brightWhite") +
            "　" +
            着色(`${块.完成}/${块.总数}${全绿 ? " 全跑完" : ""}`, 全绿 ? "brightGreen" : "brightYellow"),
        });
        表体.push({ 类型: "线", 文本: "  " + 横线(列宽们, 线.上左, 线.上中, 线.上右) });
        表体.push({ 类型: "表头", 文本: "  " + 表格行(列宽们, 表头单元, true) });
        表体.push({ 类型: "线", 文本: "  " + 横线(列宽们, 线.左中, 线.中, 线.右中) });
        for (const 项 of 块.项行) {
          序 += 1;
          const 界面 = 宽.有界 ? 取界面(项.编号) : null;
          const 进度 = 取进度(项.编号);
          const 单元们 = [
            { 文: 项.完 ? "✔" : "☐", 对齐: "center", 色: 项.完 ? "brightGreen" : "brightYellow" },
            { 文: String(项.编号), 对齐: "right", 色: "brightWhite" },
            { 文: 项.名, 色: 项.完 ? "brightWhite" : "brightYellow" },
          ];
          if (宽.有进度) 单元们.push({ 文: 进度 ? 进度.文 : "—", 对齐: "center", 色: 进度 ? "brightCyan" : "brightWhite" });
          if (宽.有新鲜度) {
            const 鲜 = 新鲜[项.编号];
            const 色 = !鲜 ? "brightYellow" : 鲜.状态 === "新鲜" ? "brightGreen" : 鲜.状态 === "陈旧" ? "brightYellow" : "brightRed";
            单元们.push({ 文: 鲜 ? 鲜.文 : "未检测", 对齐: "center", 色 });
          }
          if (宽.有结果) {
            // 打勾了但没写备注 ≠ 没跑：写「已完成」，别让人误判成没跑
            const 结果文 = 项.备注 || (项.完 ? "已完成（没写备注）" : "还没跑");
            单元们.push({ 文: 结果文, 色: 项.完 ? "brightWhite" : "brightYellow" });
          }
          if (宽.有界) 单元们.push({ 文: 界面 ? `${界面.叫法} ›` : "—", 对齐: "center", 色: 界面 ? "brightCyan" : "brightWhite" });
          表体.push({ 类型: "数据", 序, 单元们 });
        }
        表体.push({ 类型: "线", 文本: "  " + 横线(列宽们, 线.下左, 线.下中, 线.下右) });
        表体.push({ 类型: "空" });
      }

      const 行 = [];
      行.push("");
      行.push(
        "  " +
          着色(总览.日期, "brightWhite") +
          "   " +
          着色("跑完 ", "brightWhite") +
          着色(`${统.完成}/${统.总}`, 统.未跑 === 0 ? "brightGreen" : "brightYellow") +
          着色("　还差 ", "brightWhite") +
          着色(`${统.未跑}`, 统.未跑 === 0 ? "brightGreen" : "brightRed") +
          着色("　完成率 ", "brightWhite") +
          着色(`${统.完成率}%`, 统.完成率 === 100 ? "brightGreen" : "brightYellow") +
          "　" +
          (多久前 === null
            ? 着色("数据：今天还没打勾", "brightYellow")
            : 着色(`数据 ${多久前} 分钟前更新`, 多久前 > 120 ? "brightYellow" : "brightGreen")),
      );

      // 滚动窗口：底部留 3 行给「选中项」和提示
      const 底部占用 = 2 + (app.提示 ? 1 : 0);
      const 可视行 = Math.max(4, app.contentHeight - 2 - 底部占用);
      let 起 = 0;
      if (表体.length > 可视行) {
        const 锚 = 表体.findIndex((x) => x.类型 === "数据" && x.序 === 选中);
        起 = Math.max(0, Math.min((锚 >= 0 ? 锚 : 0) - Math.floor(可视行 / 2), 表体.length - 可视行));
      }
      for (const 项 of 表体.slice(起, 起 + 可视行)) {
        if (项.类型 === "空") {
          行.push("");
        } else if (项.类型 === "数据") {
          const 点 = 项.序 === 选中;
          const 行文 = "  " + 表格行(列宽们, 项.单元们, 点);
          行.push(点 ? 着色(右侧补齐(行文, app.columns), "reverse") : 行文);
        } else {
          行.push(项.文本);
        }
      }

      const 当前 = 总览.明细[选中];
      if (当前) {
        const 界面 = 取界面(当前.编号);
        const 当前进度 = 取进度(当前.编号);
        行.push(
          "  " +
            着色(`${当前.编号} ${当前.名}`, "brightWhite") +
            "　" +
            (界面 ? 着色(`回车 → ${界面.名}`, "brightCyan") : 着色("回车 → 无独立界面", "brightYellow")) +
            (当前进度 ? "　" + 着色(`进度 ${当前进度.文}（${当前进度.说明}）`, "brightCyan") : ""),
        );
      }
      if (app.提示) {
        行.push(
          "  " + 着色(适配宽度(app.提示, Math.max(20, app.columns - 4)), /✗|拦住|失败|没认出来|没有独立/.test(app.提示) ? "brightYellow" : "brightGreen"),
        );
      }
      return 行;
    },
    handleKey(键, app) {
      const 总览 = app.总览 || 读总览();
      const 共 = 总览.明细.length;
      if (键 === "up" || 键 === "down") {
        app.选中 = ((app.选中 || 0) + (键 === "down" ? 1 : -1) + 共) % 共;
        app.提示 = "";
        app.requestRender();
        return true;
      }
      if (键 === "enter") {
        const 项 = 总览.明细[app.选中 || 0];
        if (!项) return true;
        const 界面 = 取界面(项.编号);
        if (!界面) {
          app.提示 = `「${项.名}」没有独立界面：照验收标准做完，在巡检单打勾就行。`;
        } else {
          app.提示 = `正在打开 ${界面.叫法}…`;
          起一个(界面.叫法, (结果) => {
            app.提示 = `${结果.码 === 0 ? "✓" : "✗"} ${界面.叫法}：${结果.话}`;
            app.requestRender();
          });
        }
        app.requestRender();
        return true;
      }
      if (键 === "r") {
        app.总览 = 读总览();
        app.选中 = Math.min(app.选中 || 0, Math.max(0, app.总览.明细.length - 1));
        app.提示 = "";
        app.requestRender();
        return true;
      }
      return false;
    },
  };
}

// 开机预热：慢项（1号 TUI/后台进程检查要 20 秒）放后台跑，回来再重绘，绝不在渲染里等
function 预热(app) {
  const { 刷新_1号 } = require("./进度");
  刷新_1号(() => app.requestRender && app.requestRender());
}

function 主程序() {
  const app = new TUI应用({
    title: "客服工作巡检",
    pages: [造清单页()],
    statusBarProvider: () => [`${今天()}　任务清单＋进度，明细在各专项 TUI`, ``],
  });
  app.start();
  return app;
}

if (require.main === module) 主程序();

module.exports = { 造清单页, 主程序, 起一个, 算列宽 };
