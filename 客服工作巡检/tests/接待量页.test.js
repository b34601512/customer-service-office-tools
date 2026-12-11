// #896 界面：售后接待量四路页（W25 2026-12-04 建；W37 同日晚改「按老规矩」）
//
// 验的是「页面敢不敢照实说」：
//   1. 四路都在，值和时间范围同一行；null 显示 — 加缺口原因，绝不显示 0；
//   2. 直接接待的备选（本月整月 10294 + 按人 5 人）单独一行小字 + 小表，顺序不重排；
//   3. 顶栏那一句原样在页面上；
//   4. 离屏真帧：按 t 进、Esc 回，走的是总看板真实的 render 路径；
//   5. 读取器把电话根目录指到空目录时，四路里电话两路变 null，页面显示 —（不是 0）；
//   6. W37（老板 2026-12-04 18:2x「按老规矩」）：直接接待报最新一期快照的「月初累加到 X」数，
//      X 取快照自己的结束日（不是今天）、落后几天如实写、页面不得拿「今天」当标签。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { spawnSync } = require("node:child_process");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const { 剥离ANSI } = require(path.join(共享, "width.js"));
const 页 = require("../tui/接待量页");
const 总看板 = require("../tui/总巡检TUI");
const 读巡检单 = require("../tui/读巡检单");

const 读取器 = path.join(__dirname, "..", "数据源", "接待量多维度.cjs");

/** 夹具：11:2x 那份真实结构的缩样（日期用今天，避免页面真去起读取器进程） */
function 夹具(改 = {}) {
  const 日 = 页.今天();
  const 数据 = {
    日期: 日,
    窗口: { 起: 日, 止: 日 },
    生成时间: `${日} 11:15`,
    维度: [
      {
        名: "直接接待",
        值: null,
        来源: "D:/桌面/办公文件/客服数据复盘/客服数据总表.xlsx（数据明细）",
        时间范围: `没有 ${日} 这一窗口的数`,
        口径: "9号《客服数据总表》数据明细「接待会话量」按 客服岗位=售后 求和（一行＝一个客服在一家店一个统计期间；咨询来源＝全部，含转接）",
        备选: {
          说明: "9号 明细里最新的一个统计期间（不是这个窗口，别拿它当这个窗口的数）",
          时间范围: "2026-11-01~2026-11-30",
          值: 10294,
          来源: "D:/桌面/办公文件/客服数据复盘/客服数据总表.xlsx（数据明细 第5~122行，售后 59 行）",
          按人: [
            { 姓名: "陈某某", 岗位: "售后", 值: 2448 },
            { 姓名: "缪某某", 岗位: "售后", 值: 2371 },
            { 姓名: "柯某某", 岗位: "售后", 值: 2143 },
          ],
        },
      },
      {
        名: "电话接听",
        值: 2,
        来源: "5号 downloads/呼入明细(20260906--20261204).xls",
        时间范围: `${日} 00:00~24:00（截至 ${日} 09:36 下载，当天未完）`,
        口径: "5号 呼入明细 行数（一行＝一通已接通来电，含座席姓名空的行）；呼损明细不并入（5号 analysis.py 口径：合计＝呼入+呼出）",
      },
      {
        名: "电话外呼",
        值: 1,
        来源: "5号 downloads/呼出明细(20260906--20261204).xls",
        时间范围: `${日} 00:00~24:00（截至 ${日} 09:36 下载，当天未完）`,
        口径: "5号 呼出明细 行数（一行＝一次外呼，含未接通：通话时长 00:00:00）；其中接通 0 通，未接通 1 通",
      },
      {
        名: "小蟹私域接待",
        值: 21,
        来源: "1号 runtime/session-stats",
        时间范围: `${日} 00:00~24:00（按会话首条消息所在日；UTC 截日 + 锚日，实际班次 08:00~23:00；截至 ${日} 11:15，${日} 未完）`,
        口径: "1号 督办台 会话数（一行＝一个会话；主文件＋补录 按 会话id 去重，留首条时间最早那条）；剔除客服名=API 的平台账号",
      },
    ],
    时间范围: {
      结论: "无法判断",
      一致: null,
      说明: [`直接接待：没有 ${日} 这一窗口的数`, `结论：没取到数（直接接待）——缺的不能当 0，也不能拿来比。`],
    },
    缺口: [
      `直接接待：没有 ${日} 这一窗口的数（明细现有期间 2026-11-01~2026-11-30；9号 日常 T-2 单日跑批只出快照/PNG、不写明细）；需 9号/霍青桐 确认`,
      `电话接听：报表是 ${日} 09:36 下载的（≤ 窗口末日 ${日}），${日} 那天只到那一刻，值偏少`,
      `电话外呼：报表是 ${日} 09:36 下载的（≤ 窗口末日 ${日}），${日} 那天只到那一刻，值偏少`,
      `小蟹私域接待：${日} 的文件 ${日} 11:15 还在写，值只是「截至那一刻」`,
    ],
  };
  return { ...数据, ...改 };
}

function 出文(数据, 宽 = 160, 高 = 80) {
  const app = { 接待量: { 数据 }, contentHeight: 高, columns: 宽 };
  return 页.渲染(app, 宽).map(剥离ANSI).join("\n");
}

/** 夹具：W37 老规矩——直接接待报最新一期快照的月初累加数（快照止于 2026-12-01，故意不是今天） */
function 夹具_老规矩() {
  const 日 = 页.今天();
  const 止 = "2026-12-01";
  const 落后 = Math.max(0, Math.round((Date.parse(`${日}T00:00:00Z`) - Date.parse(`${止}T00:00:00Z`)) / 86400000));
  const 数据 = 夹具();
  数据.维度 = 数据.维度.map((d) =>
    d.名 === "直接接待"
      ? {
          ...d,
          值: 2683,
          来源: `D:/…/outputs/报表/快照/期-${止}_${止}.json（快照 团队.售后.sess；售后 5 人）`,
          时间范围: `月初累加到 ${止}（9号 快照 期-${止}_${止}.json）`,
          口径:
            `9号《客服数据总表》快照「月初累加到该期结束日」售后接待会话量（咨询来源＝全部，含转接）＝快照 团队.售后.sess；` +
            `同一期快照 团队.全部.sess＝6296（售前＋售后；9号 TUI 团队「接待量」卡报的是这个全部数）`,
          说明: [
            `最新一期：月初累加到 ${止}；${日} 的快照还没生成（落后 ${落后} 天），这不是 ${日} 当天数`,
            `这一期 开始日＝结束日＝${止}，是平台滚动窗口（W18 回执 §3.1 实测不是单日累加），别按天相减`,
          ],
        }
      : d,
  );
  数据.时间范围 = {
    结论: "不一致",
    一致: false,
    说明: [`直接接待：${数据.维度[0].时间范围}`, `结论：窗口不同（直接接待=${止}~${止}；其余=${日}~${日}）→ 不能直接横向比大小。`],
  };
  数据.缺口[0] = `直接接待：${日} 没有这一期快照；按老板 2026-12-04「按老规矩」报最新一期 期-${止}_${止}.json（月初累加到 ${止}），不是 ${日} 当天数`;
  return 数据;
}

test("#896 四路都在：值和时间范围同一行，口径各带一条", () => {
  const 文 = 出文(夹具());
  for (const 名 of 页.维度顺序) assert.match(文, new RegExp(`^\\s*${名}\\s`, "m"), `缺维度：${名}`);

  const 日 = 页.今天();
  // 老板要求：时间范围写在同一行，原样抄读取器
  assert.match(文, new RegExp(`电话接听\\s+2\\s+${日} 00:00~24:00（截至 ${日} 09:36 下载，当天未完）`));
  assert.match(文, new RegExp(`电话外呼\\s+1\\s+${日} 00:00~24:00`));
  assert.match(文, new RegExp(`小蟹私域接待\\s+21\\s+${日} 00:00~24:00`));
  // 口径标签
  assert.match(文, /口径：5号 呼入明细 行数/);
  assert.match(文, /口径：5号 呼出明细 行数/);
  assert.match(文, /口径：1号 督办台 会话数/);
  assert.match(文, /口径：9号《客服数据总表》/);
});

test("#896 直接接待连快照都没有：显示 — 加缺口原因，不许显示 0", () => {
  // 夹具是 W25 那份形状（值=null，只有本月整月明细备选）＝快照目录里一期都没有的退化情况。
  // 正常情况（有快照）见下方 W37 两条。
  const 文 = 出文(夹具());
  assert.match(文, /直接接待\s+—/);
  assert.match(文, /原因：没有 .* 这一窗口的数（明细现有期间 2026-11-01~2026-11-30/);
  // 「—」后面的同一行不许被写成 0；同日数和备选整月数分开（10294 是备选，不是当天）
  assert.doesNotMatch(文, /直接接待\s+0\b/);
  assert.match(文, /本月（整月明细）：10,294｜按人看本月，因为平台明细是整月的/);
});

test("#896 本月按人小表：原顺序原值，不重排不重算", () => {
  const 文 = 出文(夹具());
  assert.match(文, /│ 姓名\s+│ 接待量 │/);
  const i1 = 文.indexOf("陈某某");
  const i2 = 文.indexOf("缪某某");
  const i3 = 文.indexOf("柯某某");
  assert.ok(i1 > 0 && i2 > i1 && i3 > i2, "按人顺序被重排了（读取器给的顺序不能动）");
  assert.match(文, /陈某某 │\s+2,448/);
  assert.match(文, /缪某某 │\s+2,371/);
});

test("#896 读取器缺字段也不许把 undefined 印给老板", () => {
  const 数据 = 夹具();
  // 退化形状：备选里没有「值」，按人里也没有「值」
  数据.维度 = 数据.维度.map((d) =>
    d.名 === "直接接待" ? { ...d, 备选: { ...d.备选, 值: undefined, 按人: [{ 姓名: "甲" }] } } : d,
  );
  const 文 = 出文(数据);
  assert.ok(!文.includes("undefined"), "页面把 undefined 印出来了");
  assert.match(文, /本月（整月明细）：—｜按人看本月/);
});

test("#896 页面带总说明（木婉清已定口径，原文照放）", () => {
  const 文 = 出文(夹具());
  assert.ok(文.includes("直接接待＝9号 快照「月初累加到该期结束日」，不是单日数；按人看本月，另三路是单日窗口"));
  assert.ok(!文.includes("今天这栏是快照"), "旧的总说明（「今天这栏」）必须删掉，不许新旧并存");
  assert.match(文, /四路是否可比：无法判断/);
  assert.match(文, /缺的不能当 0，也不能拿来比/);
});

test("#896 任何宽度下都不超屏：每行显示宽度 ≤ 终端宽（否则真窗会折行、边框错位）", () => {
  for (const 宽 of [100, 120, 140, 168]) {
    const 行们 = 页.渲染({ 接待量: { 数据: 夹具() }, contentHeight: 80, columns: 宽 }, 宽).map(剥离ANSI);
    for (const 行 of 行们) {
      assert.ok(require(path.join(共享, "width.js")).显示宽度(行) <= 宽, `宽 ${宽} 超屏：${行}`);
    }
  }
});

test("#896 电话取不到：显示 — 和缺口原因，不是 0", () => {
  const 日 = 页.今天();
  const 数据 = 夹具();
  数据.维度 = 数据.维度.map((d) =>
    d.名 === "电话接听" || d.名 === "电话外呼"
      ? { ...d, 值: null, 时间范围: "", 缺口原因: undefined }
      : d,
  );
  数据.缺口 = [
    `直接接待：没有 ${日} 这一窗口的数（9号 明细只有整月）`,
    `电话接听：没有一份 呼入明细 同时覆盖 ${日}（现有 无 ~ 无）；不拼两份表（会重复计数），需 5号/霍青桐 重下一次覆盖该窗口的报表`,
    `电话外呼：没有一份 呼出明细 同时覆盖 ${日}（现有 无 ~ 无）；不拼两份表（会重复计数），需 5号/霍青桐 重下一次覆盖该窗口的报表`,
  ];
  const 文 = 出文(数据);
  assert.match(文, /电话接听\s+—/);
  assert.match(文, /电话外呼\s+—/);
  assert.match(文, /原因：没有一份 呼入明细 同时覆盖/);
  assert.match(文, /原因：没有一份 呼出明细 同时覆盖/);
  assert.doesNotMatch(文, /电话接听\s+0\b/, "取不到时不能显示 0");
  assert.doesNotMatch(文, /电话外呼\s+0\b/, "取不到时不能显示 0");
});

test("#896 离屏真帧：按 t 进接待量页、Esc 回清单（走总看板真实渲染）", () => {
  const out = new EventEmitter();
  out.columns = 160;
  out.rows = 60;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  const app = new TUI应用({ title: "客服工作巡检·总看板", pages: [总看板.造清单页()], output: out, statusBarProvider: () => ["x"] });
  app.running = true;
  app.lastFrameLines = null;
  app.总览 = 读巡检单.读总览();
  app.提示 = "";
  app.相位 = 0;
  app.选中 = 0;
  // 夹具日期＝今天：打开时不会去起真读取器进程
  app.接待量 = { 数据: 夹具() };

  const 页对象 = 总看板.造清单页();
  assert.equal(页对象.handleKey("t", app), true, "t 没被清单页接住");
  assert.equal(app.接待量视, true, "按 t 没进接待量页");
  app.render();

  const 进帧 = 剥离ANSI(out.帧.join(""));
  for (const 名 of 页.维度顺序) assert.ok(进帧.includes(名), `真帧里缺 ${名}`);
  assert.match(进帧, /直接接待\s+—/);
  assert.ok(进帧.includes("直接接待＝9号 快照「月初累加到该期结束日」，不是单日数；按人看本月，另三路是单日窗口"));
  assert.match(进帧, /本月按人/);
  assert.ok(!进帧.includes("序列号"), "进了接待量页还在画清单表");

  out.帧.length = 0;
  assert.equal(页对象.handleKey("escape", app), true, "Esc 没被接住");
  assert.equal(app.接待量视, false, "Esc 没回到清单");
  app.render();
  const 回帧 = 剥离ANSI(out.帧.join(""));
  assert.ok(回帧.includes("序列号"), "回到清单后没画清单表");
  assert.ok(回帧.includes("F9 接待量"), "键位说明里没有 F9（老板不知道按哪个键）");
});

test("#896 打开页面：后台读读取器，回来后页面能画（真实异步路径）", async () => {
  const app = { requestRender() {}, contentHeight: 60, columns: 140 };
  页.打开(app);
  assert.equal(app.接待量视, true, "打开没设接待量视");
  const 起 = Date.now();
  while ((!app.接待量 || !app.接待量.数据) && Date.now() - 起 < 60000) {
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(app.接待量 && app.接待量.数据, `读取器没回来：${(app.接待量 && app.接待量.错) || "无输出"}`);
  assert.equal(app.接待量.数据.维度.length, 4, "四路维度不齐");
  const 文 = 页.渲染(app, 140).map(剥离ANSI).join("\n");
  // W37：直接接待不再是「—」，而是最新一期快照的月初累加数（窗口写在同一个值行上）
  assert.match(文, /直接接待\s+[\d,]+\s+月初累加到 \d{4}-\d{2}-\d{2}/, "直接接待没按老规矩报月初累加数");
});

test("#896 W37 直接接待按老规矩：值行带「月初累加到 X」，X 取自快照结束日，不拿今天当标签", () => {
  const 文 = 出文(夹具_老规矩());
  assert.match(文, /直接接待\s+2,683\s+月初累加到 2026-12-01（9号 快照 期-2026-12-01_2026-12-01\.json）/);
  assert.match(文, /最新一期：月初累加到 2026-12-01；\d{4}-\d{2}-\d{2} 的快照还没生成（落后 \d+ 天），这不是 \d{4}-\d{2}-\d{2} 当天数/);
  assert.match(文, /是平台滚动窗口（W18 回执 §3\.1 实测不是单日累加），别按天相减/);
  // 硬约束：不写「今天」二字当标签；也不许把 12-04 贴到 12-01 的数上
  assert.ok(!文.includes("今天"), "页面出现了「今天」当标签");
  assert.ok(!文.includes("今日"), "页面把快照日期说成「今日」");
  // 值行（带数那一行）只能贴快照自己的结束日，不许出现查询日 2026-12-04
  const 值行 = 文.split("\n").find((l) => /直接接待\s+[\d,]+\s/.test(l));
  assert.ok(值行 && 值行.includes("月初累加到 2026-12-01"), `直接接待值行没带快照日期：${值行}`);
  assert.ok(!值行.includes("2026-12-04"), `值行拿 12-04 当标签贴 12-01 的数：${值行}`);
  // 本月（整月明细）那一格没被顶掉
  assert.match(文, /本月（整月明细）：10,294/);
});

test("#896 W37 读取器：直接接待＝最新一期快照的月初累加数，日期与快照文件名一致", () => {
  const 日 = 页.今天();
  const r = spawnSync(process.execPath, [读取器, "--日期", 日, "--漂亮=false"], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, `读取器退出码不是 0：${(r.stderr || "").slice(0, 300)}`);
  const 数据 = JSON.parse(r.stdout);
  const d = 数据.维度.find((x) => x.名 === "直接接待");
  const m = String(d.时间范围).match(/^月初累加到 (\d{4}-\d{2}-\d{2})（9号 快照 期-\1_(\d{4}-\d{2}-\d{2})\.json）$/);
  assert.ok(m, `时间范围没带「月初累加到 <结束日>」＋快照文件名：${d.时间范围}`);
  assert.equal(m[2], m[1], "快照文件名里的结束日和标签日期不一致");
  assert.equal(typeof d.值, "number", "直接接待没取到快照数");
  assert.ok(Array.isArray(d.说明) && d.说明.length, "没给「最新一期/落后几天」的说明");
  assert.match(d.说明[0], new RegExp(`^最新一期：月初累加到 ${m[1]}`));
  if (m[1] !== 日) assert.match(d.说明[0], /快照还没生成（落后 \d+ 天）/);
  // 页面：能看到快照的结束日，且不出现「今天」
  const 文 = 出文(数据);
  assert.ok(文.includes(`月初累加到 ${m[1]}`), "页面上看不到快照的结束日");
  assert.ok(!文.includes("今天"), "页面上出现「今天」当标签");
  // 老规矩不等于「另一个窗口顶这个窗口」：四路可比性必须说窗口不同
  assert.match(文, /四路是否可比：不一致/);
});

test("#896 W37 离屏真帧 140×50（真实 render 路径）：直接接待那一行带「月初累加到」和快照日期", () => {
  const out = new EventEmitter();
  out.columns = 140;
  out.rows = 50;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  const app = new TUI应用({ title: "客服工作巡检·总看板", pages: [总看板.造清单页()], output: out, statusBarProvider: () => ["x"] });
  app.running = true;
  app.lastFrameLines = null;
  app.总览 = 读巡检单.读总览();
  app.提示 = "";
  app.相位 = 0;
  app.选中 = 0;
  app.接待量 = { 数据: 夹具_老规矩() };
  const 页对象 = 总看板.造清单页();
  assert.equal(页对象.handleKey("t", app), true, "t 没被清单页接住");
  app.render();
  const 帧行们 = 剥离ANSI(out.帧.join("")).split("\n").map((x) => x.replace(/\s+$/, ""));
  const { 显示宽度 } = require(path.join(共享, "width.js"));
  for (const 行 of 帧行们) assert.ok(显示宽度(行) <= 140, `真帧超宽：${行}`);
  const 文字 = 帧行们.join("\n");
  assert.match(文字, /直接接待\s+2,683\s+月初累加到 2026-12-01/);
  assert.match(文字, /快照还没生成（落后 \d+ 天）/);
  assert.ok(!文字.includes("今天"), "真帧里出现「今天」当标签");
});

test("#896 读取器指到空电话目录：电话两路真变 null，页面显示 —", () => {
  const 空 = fs.mkdtempSync(path.join(os.tmpdir(), "接待量-空电话-"));
  const r = spawnSync(process.execPath, [读取器, "--日期", 页.今天(), "--漂亮=false"], {
    encoding: "utf8",
    timeout: 120000,
    env: { ...process.env, 接待量_五号根: 空 },
  });
  assert.equal(r.status, 0, `读取器退出码不是 0：${(r.stderr || "").slice(0, 300)}`);
  const 数据 = JSON.parse(r.stdout);
  const 电话 = 数据.维度.filter((d) => d.名 === "电话接听" || d.名 === "电话外呼");
  assert.equal(电话.length, 2);
  for (const d of 电话) {
    assert.equal(d.值, null, `${d.名} 电话根指到空目录后还给了值（会把缺数当 0）`);
    assert.ok(
      数据.缺口.some((g) => String(g).startsWith(`${d.名}：`)),
      `${d.名} 变 null 但缺口里没有原因`,
    );
  }
  const 文 = 出文(数据);
  assert.match(文, /电话接听\s+—/);
  assert.match(文, /电话外呼\s+—/);
  assert.match(文, /原因：5号 downloads 目录不存在/);
  assert.doesNotMatch(文, /电话接听\s+0\b/);
  fs.rmSync(空, { recursive: true, force: true });
});

test("#934同规则 读电话改分机键归并（2026-12-11 老板令）：命中映射改实际人、未命中保姓名、姓名空分机命中、双空未标注、两路同规则；映射缺失回退姓名直读写进口径", () => {
  const 多维度 = require("../数据源/接待量多维度.cjs");
  const XLSX = require("D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新/node_modules/xlsx");
  // 分机归一与 5号 normalizers.py:17-26 同义（桌面件与9号 reports.js 互引，别两套）
  assert.equal(多维度.归一分机("5500698003"), "8003");
  assert.equal(多维度.归一分机("18923872181"), "18923872181", "11位1开头保留全号");
  assert.equal(多维度.归一分机(""), "");
  assert.equal(多维度.归一分机(8003), "8003");
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "接待量-读电话分机-"));
  const 下载 = path.join(根, "downloads");
  fs.mkdirSync(下载);
  try {
    const 写表 = (文件名, 行们) => {
      const ws = XLSX.utils.aoa_to_sheet(行们);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
      XLSX.writeFile(wb, path.join(下载, 文件名));
    };
    写表("呼入明细(20261201--20261209).xlsx", [
      ["呼入时间", "座席姓名", "座席分机"],
      ["2026-12-05 09:00:00", "罗蒙", "5500698003"],
      ["2026-12-05 09:01:00", "缪某某", "8001"],
      ["2026-12-06 09:00:00", "", "18923872181"],
      ["2026-12-06 09:01:00", "名单外甲（售后客服）", "9999"],
      ["2026-12-07 09:00:00", "", ""],
      ["2026-11-30 09:00:00", "蒙海燕", "5500698002"],
    ]);
    写表("呼出明细(20261201--20261209).xlsx", [
      ["呼出时间", "座席姓名", "座席分机", "通话时长"],
      ["2026-12-05 10:00:00", "罗蒙", "8003", "00:01:00"],
      ["2026-12-07 10:00:00", "蒙海燕", "5500698002", "00:00:00"],
    ]);
    const 映射文件 = path.join(根, "agent_mapping.json");
    fs.writeFileSync(
      映射文件,
      JSON.stringify({
        version: 1,
        mappings: { "8001": "李某某", "8002": "柯某某", "8003": "陈某某", "18923872181": "周祥根" },
      }),
      "utf8",
    );
    const 窗 = { 起: "2026-12-01", 止: "2026-12-09", 文本: "2026-12-01~2026-12-09" };
    const 选项 = { 下载目录: 下载, 映射文件 };
    const 按人对象 = (r) => Object.fromEntries(r.按人.map((p) => [p.姓名, p.值]));

    const 缺口入 = [];
    const 入 = 多维度.读电话(窗, "接听", 缺口入, 选项);
    assert.equal(入.值, 5, `呼入窗内行数不变（窗口外不计）：${入.口径}`);
    assert.deepEqual(按人对象(入), {
      "陈某某": 1,
      "李某某": 1,
      "周祥根": 1,
      "名单外甲": 1,
      "（未标注座席）": 1,
    });
    assert.match(入.口径, /按人＝座席分机归一查5号座席映射归人/, "口径须写明新按人键");
    assert.match(入.口径, /其中 1 行分机未命中座席映射且座席姓名为空/);

    const 缺口出 = [];
    const 出 = 多维度.读电话(窗, "外呼", 缺口出, 选项);
    assert.equal(出.值, 2, `呼出行数不变：${出.口径}`);
    assert.deepEqual(按人对象(出), { "陈某某": 1, "柯某某": 1 }, "呼出路同规则：罗蒙8003→陈某某、蒙海燕5500698002→柯某某");

    // 映射文件缺失：回退姓名直读，总行数不变，回退写进口径（不静默假装归并成功）
    const 缺口回 = [];
    const 回 = 多维度.读电话(窗, "接听", 缺口回, { 下载目录: 下载, 映射文件: path.join(根, "不存在的映射.json") });
    assert.equal(回.值, 5, "映射缺失不整块缺数");
    assert.deepEqual(按人对象(回), { "罗蒙": 1, "缪某某": 1, "名单外甲": 1, "（未标注座席）": 2 });
    assert.match(回.口径, /回退姓名直读、未按分机归并/, "回退必须写进口径");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
