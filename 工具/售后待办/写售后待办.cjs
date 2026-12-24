#!/usr/bin/env node
/**
 * 写售后待办（企微智能表格「售后待办清单」）
 * 用户 2026-09-29 明确：售后的待办事项就是这张子表；对应的是新出的「售前待办清单」。
 *
 * 用法：
 *   node 工具/售后待办/写售后待办.cjs --content "要售后做什么" [--deadline "2026-09-30 00:00:00"] [--priority 一般] [--dry-run] [--at HH:MM]
 * 说明：
 *   - 只做「新增一行」，不删不改；写完会回读确认（优先认新增返回的 record_id，拿不到才用正文前 20 字）。
 *   - **负责人默认由工具自己查**（28号 排班表「此刻在班」的售后值班人）；查不到就报错不写。
 *     要派给定人：--owner <userid> --owner-name <名字>（两个必须一起给）。
 *   - 2026-11-05 黎路遥问「李某某今天没上班，为何写的是他」→ 拆掉旧的「不传就默默给组长」兜底。
 *   - 2026-11-08 #779：组长在班（底色 null）不再被「二次判定」拒掉；派单原因写进工单正文。
 *     --at HH:MM 只用于复跑核对（判定口径仍是 28 号那一套），不给就按现在判。
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { 整理正文 } = require('./售后待办整理规则');

// 值班/排班**口径统一在 28号 项目**（用户 2026-09-30：「专门讲安排工作、看排班表…统一迁移到这里来」）：
// 本条只负责“照着 28号 的结论派人”，不再自己维护值班名单/排班表链接。
// 2026-10-11 28号 物理搬走（老地方只剩指路条）→ 引用改新址；备份：D:\备份文件夹\2026-10-11-焦宛儿-改28引用前备份\
const 值班库 = require('D:/硅基公司/员工/04.排班派活专员·焦宛儿/专项/排班与派活/src/lib/值班');
const 排班库 = require('D:/硅基公司/员工/04.排班派活专员·焦宛儿/专项/排班与派活/src/lib/排班读取');

// 表 docid = **公司私有数据，不进仓库**（仓库是公开的）：从本机配置读，环境变量优先。
// 本机配置：27.企业微信机器人/project-config/售后待办.local.json → {"docid":"s3_…","sheet":"售后待办清单"}
// 2026-10-21 套件统一后，这个脚本搬出旧 27 号（它只给木婉清用，不是公司标准，所以不塞共享那套）：
// 本机配置就跟它放一起，路径不再跨目录。
const 本机配置路径 = path.join(__dirname, '售后待办.local.json');
function 读表配置(env, 配置路径) {
  const e = env || process.env;
  if (e.WECOM_售后待办DOCID) return { docid: e.WECOM_售后待办DOCID, sheet: e.WECOM_售后待办SHEET || '售后待办清单' };
  const p = 配置路径 || 本机配置路径;
  if (!fs.existsSync(p)) {
    throw new Error(`没读到售后待办表的 docid（公司私有数据，不进仓库）：请在本机建 ${p}，写 {"docid":"s3_…"}`);
  }
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!j.docid) throw new Error(p + ' 里没有 docid');
  return { docid: j.docid, sheet: j.sheet || '售后待办清单' };
}
const SHEET = '售后待办清单';
const WECOM = 'C:/Users/b3460/AppData/Roaming/npm/node_modules/@wecom/cli/bin/wecom.js';
// 组长**不是默认负责人**（2026-11-05：他不一定在岗，默默派给他 = 派给不在岗的人）；
// 组长是谁、userid 是什么，只在 28号 名单里有一份；本工具不再抄。
const 优先级选项 = { 一般: { id: 'oonpZv', text: '一般' } };

/**
 * 读「此刻售后谁值班」：由 28号 读排班表底色 + 名单判定（本项目不再自带一份）。
 * **只判一次**：把 28号 的结论（userId / userName / 底色 / 理由）原样交出去。
 * 2026-11-08 #779（05号实测）：以前这里把结论退化成 [{姓名,底色,班次}]，再交给 挑选值班负责人() 重判一次。
 * 组长值班时底色是 null、他又不在「当日有色人员」里 → 班次跟着丢 → 第二次必然 found=false，
 * 于是「组长在班」被报成「挑不到此刻在班的值班人」。同一份数据判两次＝第一次的证据被丢掉；
 * 这种「二次判定」的路已整条删除，不保留兼容壳。
 * @param {{配置?:object, 报告?:object, 当前时间?:Date}} [选项] 复跑/单测可传桩（默认：28号配置 + 现读排班表 + 现在）
 */
function 读此刻值班(选项) {
  const o = 选项 || {};
  const 用配置 = o.配置 || 排班库.读配置();
  const 报告 = o.报告 || 排班库.读排班(undefined, 用配置);
  const 结果 = 值班库.从报告挑值班(报告, '售后', 用配置, o);
  if (!结果.found || !结果.userId) {
    throw new Error('按「底色＋此时此刻在班次」挑不到唯一售后值班人：' + (结果.理由 || '无理由') + '（口径与名单在 排班与派活）');
  }
  return 结果;
}

/** 不传 --owner 时，工单正文要说清「为什么是他」——读表的人看到组长没底色，得知道这是排班判的，不是人手挑的 */
function 派单说明(ownerName, 来源) {
  return 来源 === '值班（组长在班）'
    ? `（按当日排班由组长值班跟进：${ownerName}）`
    : `（按当日排班由此刻在岗值班跟进：${ownerName}）`;
}

function 解析参数(argv) {
  const out = { 优先级: '一般', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--content') out.content = argv[++i];
    else if (a === '--owner' && argv[i + 1] === 'auto') { out.ownerAuto = true; i += 1; }
    else if (a === '--owner') out.ownerId = argv[++i];
    else if (a === '--owner-name') out.ownerName = argv[++i];
    else if (a === '--deadline') out.deadline = argv[++i];
    else if (a === '--priority') out.优先级 = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--at') out.at = String(argv[++i] || '').trim();
    // 黎路遥 2026-11-17 10:06：客服通知要「工单 + 群里 @ 当班人」，不许私聊；
    // 2026-11-17 10:19：老板不愿再看见「同样功能的多个工具」——不另写脚本，就在本工具加一个开关。
    else if (a === '--群') out.群 = String(argv[++i] || '').trim();
    else if (a === '--理由') out.理由 = String(argv[++i] || '').trim();
    else if (a === '--例外') out.例外 = String(argv[++i] || '').trim();
    else if (a === '--订单号') {
      if (out.订单号) throw new Error('--订单号 只能给一次');
      const 值 = String(argv[++i] ?? '').trim();
      if (!值 || 值.startsWith('--')) throw new Error('--订单号 后面要有单号');
      out.订单号 = 值;
    }
    else if (a === '--店铺') {
      if (out.店铺) throw new Error('--店铺 只能给一次');
      const 值 = String(argv[++i] ?? '').trim();
      if (!值 || 值.startsWith('--')) throw new Error('--店铺 后面要有店名');
      out.店铺 = 值;
    }
    else if (a === '--人' || a === '--私聊') {
      throw new Error('不给客服私聊：客服通知只走「工单+群里@当班人」（黎路遥 2026-11-17）。要去掉 --人/--私聊 这个入口。');
    }
  }
  if (!out.content) throw new Error('缺少 --content');
  if (out.at && !/^\d{1,2}:\d{2}$/.test(out.at)) throw new Error(`--at 格式要 HH:MM（拿到「${out.at}」）`);
  return out;
}

/** 工单写成功后，把「@值班人 + 事项」发到指定群（不加 --群 就只打印这条，不发）。 */
function 发群提醒({ 群, 负责人, content, deadline, 理由, 例外 }) {
  const 正文 = `@${负责人} ${content}\n（已开工单，负责人＝今天售后值班人 ${负责人}，截止 ${deadline}；客服通知只走工单+群，不私聊）`;
  if (!群) return { 发了: false, 正文 };
  const 发 = path.join(__dirname, '..', '企微', '发企微.cjs');
  const args = ['--群', 群, '--text', 正文,
    '--理由', 理由 || '售后值班人要接单，全组都得知道谁在处理',
    '--例外', 例外 || '客服通知只走工单+群，私聊不留痕', '--send'];
  try {
    const 出 = execFileSync(process.execPath, [发, ...args], { encoding: 'utf8', timeout: 180000 });
    return { 发了: true, ok: /全部发送成功/.test(出), 正文, 尾部: 出.trim().split(/\r?\n/).slice(-2).join(' ｜ ') };
  } catch (e) {
    return { 发了: true, ok: false, 正文, 尾部: String((e.stdout || '') + (e.stderr || '')).slice(0, 400) };
  }
}

function 构造记录({ content, ownerId, ownerName, deadline, 优先级, 订单号, 店铺 }) {
  // 2026-10-18 惨案（焦宛儿报，29 号实测同一坑）：只传 --owner 不传 --owner-name 时，
  // 以前会落成「售后」两个字——表里看上去像派了人、实际不是真人名（微信里也 @ 不到）。
  // 现在：给了 userId 但没给名字，宁可抛错不静默编个假名（宁可停下问人，不许猜）。
  if (ownerId && !ownerName) {
    throw new Error('传了 --owner 就必须同时传 --owner-name（否则负责人会显示成「售后」这种假名，不是真人）；不知道名字就改用 --owner auto');
  }
  // 2026-11-05 黎路遥问：李某某今天没上班，为什么待办里写的是他。
  // 根因就是这一行旧的「没传 owner 就默默给组长 李某某」——**静默兜底**：
  // 组长可能休息/请假，派给他等于派给一个不在岗的人，14 号工单提醒还会白 @ 他。
  // 所以默认改成「查 28号 排班表的此刻值班人」；挑不到就硬报错，不给任何人发。
  if (!ownerId || !ownerName) throw new Error('内部错误：没定下负责人，不许写表（不猜、不兜底）');
  const 负责人 = [{ userId: ownerId, userName: ownerName }];
  // 2026-12-22 #1207（老板令）：按列填——订单号/店铺进对应列，待办事项里不重复写。
  // 传了 --订单号/--店铺 用传入值；正文里还藏着单号/店名也自动拆进列并从正文去掉
  // （旧调用方没改完也不会继续把单号/店名写进一列，程序层兜住）。
  const 整理 = 整理正文({ 正文: content, 订单号, 店铺 });
  const values = {
    优先级: [优先级选项[优先级] || 优先级选项['一般']],
    待办事项: [{ type: 'text', text: 整理.待办事项 }],
    截止时间: deadline || new Date(Date.now() + 86400000).toISOString().slice(0, 10) + ' 00:00:00',
    是否完成: false,
    负责人,
  };
  if (整理.订单号) values.订单号 = [{ type: 'text', text: 整理.订单号 }];
  if (整理.店铺) values.店铺 = [{ type: 'text', text: 整理.店铺 }];
  return { values }; 
}

/** 从回读记录里取某列文本（表里文本列形状是 [{ type:'text', text:'…' }]；也兼容字符串）。 */
function 取列文本(记录, 列名) {
  const v = 记录 && 记录.values ? 记录.values[列名] : undefined;
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map((x) => (x && (x.text ?? '')) || '').join('');
  if (typeof v === 'object') return String(v.text ?? v.Text ?? '');
  return String(v);
}

function 写({ content, ownerId: 入参Id, ownerName: 入参名, deadline, 优先级, dryRun, at, 订单号, 店铺 }) {
  if (!入参Id && 入参名) throw new Error('只给 --owner-name 不给 --owner（userid）派不了人；不知道 userid 就什么 owner 都别传，工具自己查值班');
  // **默认就是查值班**（黎路遥 2026-11-05 定：一个命令调完，人由工具自己定）：
  // 不传 --owner 与传 --owner auto 完全等价；以前那种「不传就默默给组长李某某」已拆。
  const 选项 = at ? { 当前时间: new Date(`${排班库.今天()}T${at}:00`) } : {};
  let ownerId = 入参Id;
  let ownerName = 入参名;
  let 来源 = '显式指定';
  let 判定理由 = '';
  if (!ownerId) {
    // #779：一次判定。组长在班（底色 null）也在这里拿到 userId，不再被第二步拒掉。
    const 值班 = 读此刻值班(选项);
    ownerId = 值班.userId;
    ownerName = 值班.userName;
    来源 = 值班.底色 ? '值班（排班表此刻在班）' : '值班（组长在班）';
    判定理由 = 值班.理由 || '';
  }
  const 正文 = 来源 === '显式指定' ? content : content + 派单说明(ownerName, 来源);
  const rec = 构造记录({ content: 正文, ownerId, ownerName, deadline, 优先级, 订单号, 店铺 });
  const 期望单号 = 取列文本(rec, '订单号');
  const 期望店铺 = 取列文本(rec, '店铺');
  const 期望正文 = 取列文本(rec, '待办事项');
  const { docid } = 读表配置();
  const args = ['smartsheet', 'records', 'add', '--docid', docid, '--sheet-title', SHEET, '--records', JSON.stringify([rec])];
  if (dryRun) return { dryRun: true, 负责人: ownerName, 负责人来源: 来源, 判定理由, 判定时刻: at || '现在', 正文: 期望正文, args, rec };
  const out = execFileSync(process.execPath, [WECOM, ...args], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  const key = 期望正文.slice(0, 20);
  const 新行id = (out.match(/"record_id"\s*:\s*"([^"]+)"/) || [])[1] || null;

  // 回读：1000 条一页往后翻，优先认「新行 id」、拿不到 id 才用正文前 20 字兜底。
  // 为什么不再写死 limit 300：2026-11-05 这张表长到 301 行，回读扫不到就误报「未命中」，
  // 而记录其实建成了（李沅茁当天撞上，白查一轮）。翻页 + 双凭据后，表长到几千行也不会假报。
  let hit = false;
  let 方式 = null;
  let 扫了 = 0;
  let 命中记录 = null;
  for (let 页 = 0; 页 < 5 && !hit; 页++) {
    const back = execFileSync(process.execPath, [WECOM, 'smartsheet', 'records', 'list', '--docid', docid, '--sheet-title', SHEET, '--limit', '1000', '--start', String(页 * 1000)], { encoding: 'utf8', maxBuffer: 60 * 1024 * 1024 });
    let 批 = [];
    try { const j = JSON.parse(back); 批 = j.records || j.data || []; } catch { 批 = []; }
    const 行数 = (back.match(/"record_id"/g) || []).length;
    扫了 += 行数;
    if (新行id ? back.includes(新行id) : back.includes(key)) {
      hit = true; 方式 = 新行id ? '记录id' : '正文前20字';
      命中记录 = 新行id
        ? (批.find((r) => r && r.record_id === 新行id) || null)
        : (批.find((r) => 取列文本(r, '待办事项').includes(key)) || null);
    }
    if (行数 < 1000) break; // 最后一页
  }
  // #1206/#1207：订单号/店铺（传入或从正文自动拆出）与正文都按 record_id 回读逐字核对。
  const 传了订单号 = Boolean(期望单号);
  const 传了店铺 = Boolean(期望店铺);
  const 需字段核对 = Boolean(传了订单号 || 传了店铺);
  let 字段核对 = null;
  if (需字段核对) {
    const 回读订单号 = 取列文本(命中记录, '订单号');
    const 回读店铺 = 取列文本(命中记录, '店铺');
    const 回读正文 = 取列文本(命中记录, '待办事项');
    const 列一致 = Boolean(命中记录)
      && (!传了订单号 || 回读订单号 === 期望单号)
      && (!传了店铺 || 回读店铺 === 期望店铺);
    const 正文一致 = Boolean(命中记录) && 回读正文 === 期望正文;
    const 一致 = 列一致 && 正文一致;
    字段核对 = {
      ok: 一致,
      ...(传了订单号 ? { 订单号: 回读订单号 } : {}),
      ...(传了店铺 ? { 店铺: 回读店铺 } : {}),
      正文回读一致: 正文一致,
      字段回读一致: 一致,
    };
  }
  return {
    ok: 字段核对 ? 字段核对.ok : true,
    ...(字段核对 && 传了订单号 ? { 订单号: 字段核对.订单号 } : {}),
    ...(字段核对 && 传了店铺 ? { 店铺: 字段核对.店铺 } : {}),
    ...(字段核对 ? { 字段回读一致: 字段核对.字段回读一致, 正文回读一致: 字段核对.正文回读一致 } : {}),
    负责人: ownerName, 负责人来源: 来源, 判定理由, 判定时刻: at || '现在',
    回读命中: hit, 命中方式: 方式, 扫了行数: 扫了, 新行id, 关键词: key, 原始响应长度: out.length,
  };
}

if (require.main === module) {
  try {
    const 参 = 解析参数(process.argv.slice(2));
    const r = 写(参);
    console.log(JSON.stringify({ ...r, args: undefined, rec: r.rec }, null, 1).slice(0, 1600));
    // 回读未命中或订单号/店铺字段不一致：照旧失败口径 exitCode 3（不一致时 ok:false，不接着发群）
    if (r.回读命中 === false || r.字段回读一致 === false) process.exitCode = 3;
    // 工单落盘后才发群；表没写进就不发（不假装已通知）
    if (r.ok && !参.dryRun) {
      const 群 = 发群提醒({
        群: 参.群, 负责人: r.负责人,
        content: 参.content,
        deadline: r.deadline || 参.deadline || '',
        理由: 参.理由, 例外: 参.例外,
      });
      if (!群.发了) console.log('\n（未给 --群，只打印群正文；确认后加 --群 售后群）\n' + 群.正文);
      else if (群.ok) console.log('\n✓ 已在「' + 参.群 + '」@ ' + r.负责人 + '（工单+群都到位）');
      else { console.error('\n✗ 群消息没发出去：' + 群.尾部); process.exitCode = 5; }
    }
  } catch (e) {
    console.error('失败：' + e.message);
    process.exitCode = 2;
  }
}
module.exports = { 解析参数, 构造记录, 取列文本, 派单说明, 读此刻值班, 读表配置, 值班库, 排班库, 整理正文, SHEET };
