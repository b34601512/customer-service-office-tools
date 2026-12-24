#!/usr/bin/env node
'use strict';

/**
 * 按订单号或记录号勾完成一条售后待办。
 * 用法：node 工具/售后待办/勾完成.cjs --订单号 <单号> [--干跑]
 *       node 工具/售后待办/勾完成.cjs --记录号 <record_id> [--干跑]
 * 只更新「是否完成」为 JSON 布尔 true；0 条或多条命中都拒绝，写后按 record_id 回读。
 * 记录号用于派回访这类正文里没有订单号的待办（如 `EKF9kn`），直接按 record_id 定位，不再靠正文猜。
 */
const { execFileSync } = require('node:child_process');
const {
  WECOM,
  售后,
  列工单,
  工单正文,
  记录订单号,
  已完成,
} = require('D:/硅基公司/员工/05.发票专员·李沅芷/工具/发票收尾/售后待办读.js');

const 执行选项 = { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 180000 };

class 回读不一致错误 extends Error {
  constructor(message) {
    super(message);
    this.name = '回读不一致错误';
    this.exitCode = 3;
  }
}

function 解析参数(argv) {
  const out = { 干跑: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--订单号') {
      if (out.订单号) throw new Error('--订单号 只能给一次');
      const 值 = argv[++i];
      if (!值 || 值.startsWith('--')) throw new Error('--订单号 后面要有单号');
      out.订单号 = 值.trim();
    } else if (a === '--记录号') {
      if (out.记录号) throw new Error('--记录号 只能给一次');
      const 值 = argv[++i];
      if (!值 || 值.startsWith('--')) throw new Error('--记录号 后面要有记录号');
      out.记录号 = 值.trim();
    } else if (a === '--干跑') {
      out.干跑 = true;
    } else {
      throw new Error(`不认识的参数：${a}`);
    }
  }
  if (!out.订单号 && !out.记录号) throw new Error('缺少 --订单号 或 --记录号');
  if (out.订单号 && out.记录号) throw new Error('--订单号 和 --记录号 只能给一个（两种定位方式不混用）');
  return out;
}

function 正文摘要(正文) {
  const 一行 = String(正文 || '').replace(/\s+/g, ' ').trim();
  return 一行.length > 120 ? 一行.slice(0, 120) + '…' : 一行;
}

/** 订单号按完整Token匹配，避免 123 误命中 1234；中文标点不充当Token边界。 */
function 订单号出现次数(正文, 订单号) {
  let 次数 = 0;
  let 位置 = 0;
  while ((位置 = 正文.indexOf(订单号, 位置)) !== -1) {
    const 前 = 正文[位置 - 1] || '';
    const 后 = 正文[位置 + 订单号.length] || '';
    if (!/[A-Za-z0-9]/.test(前) && !/[A-Za-z0-9]/.test(后)) 次数 += 1;
    位置 += 订单号.length;
  }
  return 次数;
}

/** 按 record_id 精确定位：0 条或多条都拒绝（记录号应唯一）。 */
function 找唯一记录(记录列表, 记录号) {
  if (!Array.isArray(记录列表)) throw new Error('售后待办读取结果不是记录数组');
  const 命中 = 记录列表.filter((记录) => 记录 && 记录.record_id === 记录号);
  if (命中.length === 0) throw new Error(`记录号 ${记录号} 在售后待办中匹配到 0 条，拒绝勾选`);
  if (命中.length > 1) throw new Error(`记录号 ${记录号} 匹配到 ${命中.length} 条，拒绝勾选`);
  return 命中[0];
}

function 找唯一工单(记录列表, 订单号) {
  if (!Array.isArray(记录列表)) throw new Error('售后待办读取结果不是记录数组');
  const 命中 = 记录列表.map((记录) => {
    const 列号 = 记录订单号(记录).split(/[，,、;；\s]+/).map((x) => x.trim()).filter(Boolean);
    const 列含 = 列号.includes(订单号);
    // #1207：订单号已从正文拆进「订单号」列，优先认列；老行/异常行再按正文完整 Token 匹配。
    const 次数 = 列含 ? 1 : 订单号出现次数(工单正文(记录), 订单号);
    return { 记录, 次数 };
  }).filter((项) => 项.次数 > 0);

  if (命中.length === 0) {
    throw new Error(`订单号 ${订单号} 在售后待办中匹配到 0 条，拒绝勾选`);
  }
  if (命中.length > 1) {
    const ids = 命中.map((项) => 项.记录.record_id).join('、');
    throw new Error(`订单号 ${订单号} 在售后待办中匹配到 ${命中.length} 条（${ids}），拒绝勾选`);
  }
  if (命中[0].次数 !== 1) {
    throw new Error(`订单号 ${订单号} 在同一条工单正文中出现 ${命中[0].次数} 次，拒绝勾选`);
  }
  return 命中[0].记录;
}

function 构造更新请求(docid, sheet, recordId) {
  return {
    docid,
    sheet_title: sheet,
    type: 'update',
    key_type: 'field_title',
    records: [{
      record_id: recordId,
      // checkbox 必须传 JSON 布尔值；传字符串 "true" 会被企微拒绝。
      values: { 是否完成: true },
    }],
  };
}

function 执行更新(请求, 执行) {
  const 跑 = 执行 || execFileSync;
  const 输出 = 跑(process.execPath, [
    WECOM, 'smartsheet', 'records', 'update', '--json', JSON.stringify(请求),
  ], 执行选项);
  const 响应 = JSON.parse(String(输出));
  if (响应.errcode != null && 响应.errcode !== 0) {
    throw new Error(`更新失败：errcode=${响应.errcode} ${响应.errmsg || ''}`.trim());
  }
  return 响应;
}

function 勾完成(参数, 依赖) {
  const o = 依赖 || {};
  const 订单号 = String(参数.订单号 || '').trim();
  const 记录号 = String(参数.记录号 || '').trim();
  if (!订单号 && !记录号) throw new Error('缺少 --订单号 或 --记录号');
  if (订单号 && 记录号) throw new Error('--订单号 和 --记录号 只能给一个');
  const 读列表 = o.列工单 || 列工单;
  const 记录 = 记录号 ? 找唯一记录(读列表(), 记录号) : 找唯一工单(读列表(), 订单号);
  const 结果 = {
    record_id: 记录.record_id,
    正文摘要: 正文摘要(工单正文(记录)),
    当前完成状态: 已完成(记录),
  };

  if (参数.干跑) return 结果;
  if (已完成(记录)) return { ...结果, 结果: '已勾过', 已写入: false };

  const 读配置 = o.读表配置 || (() => 售后.读表配置());
  const { docid, sheet } = 读配置();
  if (!记录.record_id) throw new Error('命中的工单没有 record_id，拒绝更新');
  执行更新(构造更新请求(docid, sheet, 记录.record_id), o.执行);

  const 回读列表 = 读列表();
  const 回读 = 回读列表.filter((项) => 项.record_id === 记录.record_id);
  if (回读.length !== 1) {
    throw new 回读不一致错误(`回读 record_id ${记录.record_id} 命中 ${回读.length} 条，不能确认勾选成功`);
  }
  if (回读[0].values?.是否完成 !== true) {
    throw new 回读不一致错误(`回读 record_id ${记录.record_id} 的「是否完成」不是 true，不能确认勾选成功`);
  }
  return { ...结果, 当前完成状态: true, 结果: '已勾完成', 已写入: true };
}

if (require.main === module) {
  try {
    const r = 勾完成(解析参数(process.argv.slice(2)));
    if (r.结果 === '已勾过') console.log('已勾过');
    else if (r.结果 === '已勾完成') console.log(`已勾完成：${r.record_id}`);
    else console.log(JSON.stringify({
      record_id: r.record_id,
      正文摘要: r.正文摘要,
      当前完成状态: r.当前完成状态,
    }, null, 2));
  } catch (e) {
    console.error('失败：' + e.message);
    process.exitCode = e.exitCode || 2;
  }
}

module.exports = {
  解析参数,
  正文摘要,
  订单号出现次数,
  找唯一记录,
  找唯一工单,
  构造更新请求,
  执行更新,
  勾完成,
};
