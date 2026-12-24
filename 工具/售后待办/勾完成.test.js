// 勾完成.cjs 的纯单测：记录列表和命令执行全部注入桩，不读写表、不触网。
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  解析参数,
  订单号出现次数,
  找唯一记录,
  找唯一工单,
  构造更新请求,
  勾完成,
} = require('./勾完成.cjs');

const 订单号 = '20261130001';

function 工单(recordId, 正文, 是否完成 = false) {
  return {
    record_id: recordId,
    values: {
      待办事项: [{ type: 'text', text: 正文 }],
      负责人: [{ userId: 'u-test', userName: '测试负责人' }],
      截止时间: '2026-12-01 00:00:00',
      是否完成,
    },
  };
}

test('唯一匹配：只更新是否完成，并按 record_id 回读 true 才成功', () => {
  const 原记录 = 工单('rec-1', `客户退款，订单号：${订单号}，已通知拦截`);
  let 读次数 = 0;
  let 写次数 = 0;
  let 调用;
  const r = 勾完成({ 订单号 }, {
    列工单: () => {
      读次数 += 1;
      return 读次数 === 1 ? [原记录] : [{ ...原记录, values: { ...原记录.values, 是否完成: true } }];
    },
    读表配置: () => ({ docid: 'doc-test', sheet: 'sheet-test' }),
    执行: (...args) => {
      写次数 += 1;
      调用 = args;
      return JSON.stringify({ errcode: 0, errmsg: 'ok' });
    },
  });

  assert.equal(r.record_id, 'rec-1');
  assert.equal(r.结果, '已勾完成');
  assert.equal(r.当前完成状态, true);
  assert.equal(读次数, 2);
  assert.equal(写次数, 1);
  assert.equal(调用[0], process.execPath);
  assert.deepEqual(调用[1].slice(1, 5), ['smartsheet', 'records', 'update', '--json']);
  const 请求 = JSON.parse(调用[1][5]);
  assert.deepEqual(请求, {
    docid: 'doc-test',
    sheet_title: 'sheet-test',
    type: 'update',
    key_type: 'field_title',
    records: [{ record_id: 'rec-1', values: { 是否完成: true } }],
  });
  assert.deepEqual(Object.keys(请求.records[0].values), ['是否完成']);
  assert.equal(typeof 请求.records[0].values.是否完成, 'boolean');
});

test('0 条命中：拒绝且不读配置、不更新', () => {
  let 读配置次数 = 0;
  let 写次数 = 0;
  assert.throws(() => 勾完成({ 订单号 }, {
    列工单: () => [工单('rec-1', '正文没有这个单号')],
    读表配置: () => { 读配置次数 += 1; return { docid: 'doc-test', sheet: 'sheet-test' }; },
    执行: () => { 写次数 += 1; return '{"errcode":0}'; },
  }), /匹配到 0 条/);
  assert.equal(读配置次数, 0);
  assert.equal(写次数, 0);
});

test('多条命中：拒绝且不更新', () => {
  let 写次数 = 0;
  assert.throws(() => 勾完成({ 订单号 }, {
    列工单: () => [
      工单('rec-1', `订单号：${订单号}，第一条`),
      工单('rec-2', `订单号：${订单号}，第二条`),
    ],
    读表配置: () => ({ docid: 'doc-test', sheet: 'sheet-test' }),
    执行: () => { 写次数 += 1; return '{"errcode":0}'; },
  }), /匹配到 2 条.*rec-1、rec-2/);
  assert.equal(写次数, 0);
});

test('干跑：只返回 record_id、正文摘要、当前完成状态，不更新也不再回读', () => {
  let 读次数 = 0;
  let 读配置次数 = 0;
  let 写次数 = 0;
  const r = 勾完成({ 订单号, 干跑: true }, {
    列工单: () => { 读次数 += 1; return [工单('rec-1', `  订单号：${订单号}\n已拦截  `)]; },
    读表配置: () => { 读配置次数 += 1; return { docid: 'doc-test', sheet: 'sheet-test' }; },
    执行: () => { 写次数 += 1; return '{"errcode":0}'; },
  });
  assert.deepEqual(r, {
    record_id: 'rec-1',
    正文摘要: `订单号：${订单号} 已拦截`,
    当前完成状态: false,
  });
  assert.equal(读次数, 1);
  assert.equal(读配置次数, 0);
  assert.equal(写次数, 0);
});

test('已 true：打印已勾过，不重复 update、不回读', () => {
  let 读次数 = 0;
  let 写次数 = 0;
  const r = 勾完成({ 订单号 }, {
    列工单: () => { 读次数 += 1; return [工单('rec-1', `订单号：${订单号}`, true)]; },
    读表配置: () => { throw new Error('已完成不应读配置'); },
    执行: () => { 写次数 += 1; return '{"errcode":0}'; },
  });
  assert.equal(r.结果, '已勾过');
  assert.equal(r.当前完成状态, true);
  assert.equal(r.已写入, false);
  assert.equal(读次数, 1);
  assert.equal(写次数, 0);
});

test('update 参数只有是否完成，且值为 JSON 布尔 true', () => {
  const 请求 = 构造更新请求('doc-test', 'sheet-test', 'rec-1');
  assert.equal(请求.type, 'update');
  assert.deepEqual(请求.records, [{ record_id: 'rec-1', values: { 是否完成: true } }]);
  assert.deepEqual(Object.keys(请求.records[0].values), ['是否完成']);
  assert.equal(请求.records[0].values.是否完成, true);
  assert.equal(typeof JSON.parse(JSON.stringify(请求)).records[0].values.是否完成, 'boolean');
});

test('回读仍不是 true：失败退出码非 0，不自动重试', () => {
  const 原记录 = 工单('rec-1', `订单号：${订单号}`);
  let 读次数 = 0;
  let 写次数 = 0;
  assert.throws(() => 勾完成({ 订单号 }, {
    列工单: () => {
      读次数 += 1;
      return 读次数 === 1 ? [原记录] : [{ ...原记录, values: { ...原记录.values, 是否完成: false } }];
    },
    读表配置: () => ({ docid: 'doc-test', sheet: 'sheet-test' }),
    执行: () => { 写次数 += 1; return '{"errcode":0}'; },
  }), (e) => {
    assert.match(e.message, /回读 record_id rec-1.*不是 true/);
    assert.equal(e.exitCode, 3);
    return true;
  });
  assert.equal(读次数, 2);
  assert.equal(写次数, 1);
});

test('订单号按完整Token匹配，不把 123 误当成 1234', () => {
  assert.equal(订单号出现次数('订单号：123，已处理', '123'), 1);
  assert.equal(订单号出现次数('订单号：1234，已处理', '123'), 0);
  assert.equal(订单号出现次数('123和123', '123'), 2);
  assert.throws(() => 找唯一工单([工单('rec-1', '订单号：1234')], '123'), /匹配到 0 条/);
});

test('同一正文重复出现订单号：也拒绝，不猜哪一处', () => {
  assert.throws(
    () => 找唯一工单([工单('rec-1', `订单号：${订单号}；复核单号：${订单号}`)], 订单号),
    /出现 2 次/
  );
});

test('update 返回非 0：立即失败，不重试也不再回读', () => {
  let 读次数 = 0;
  let 写次数 = 0;
  assert.throws(() => 勾完成({ 订单号 }, {
    列工单: () => { 读次数 += 1; return [工单('rec-1', `订单号：${订单号}`)]; },
    读表配置: () => ({ docid: 'doc-test', sheet: 'sheet-test' }),
    执行: () => { 写次数 += 1; return '{"errcode":640027,"errmsg":"字段类型错误"}'; },
  }), /errcode=640027/);
  assert.equal(读次数, 1);
  assert.equal(写次数, 1);
});

// ── --记录号（#941：派回访待办正文里没有订单号，按 EKF9kn 这类 record_id 勾） ──

test('参数：--记录号 与 --订单号 二选一，两个都给/都不给都拒绝', () => {
  assert.deepEqual(解析参数(['--记录号', 'EKF9kn']), { 干跑: false, 记录号: 'EKF9kn' });
  assert.deepEqual(解析参数(['--订单号', 订单号, '--干跑']), { 干跑: true, 订单号 });
  assert.throws(() => 解析参数([]), /缺少 --订单号 或 --记录号/);
  assert.throws(() => 解析参数(['--记录号', 'EKF9kn', '--订单号', 订单号]), /只能给一个/);
});

test('记录号：按 record_id 精确定位，0 条或多条都拒绝', () => {
  assert.equal(找唯一记录([工单('rec-1', '没有任何单号')], 'rec-1').record_id, 'rec-1');
  assert.throws(() => 找唯一记录([工单('rec-1', '正文')], 'rec-404'), /匹配到 0 条/);
  assert.throws(
    () => 找唯一记录([工单('rec-1', '甲'), 工单('rec-1', '乙')], 'rec-1'),
    /匹配到 2 条/,
  );
});

test('记录号勾完成：正文没有订单号也能更新，且只改是否完成', () => {
  const 原记录 = 工单('EKF9kn', '[2026-12-02 电话漏接巡检] 回访 13800000001（宝鸡）');
  let 读次数 = 0;
  let 调用;
  const r = 勾完成({ 记录号: 'EKF9kn' }, {
    列工单: () => {
      读次数 += 1;
      return 读次数 === 1
        ? [原记录]
        : [{ ...原记录, values: { ...原记录.values, 是否完成: true } }];
    },
    读表配置: () => ({ docid: 'doc-test', sheet: 'sheet-test' }),
    执行: (...args) => { 调用 = args; return '{"errcode":0,"errmsg":"ok"}'; },
  });

  assert.equal(r.record_id, 'EKF9kn');
  assert.equal(r.结果, '已勾完成');
  const 请求 = JSON.parse(调用[1][5]);
  assert.deepEqual(请求.records, [{ record_id: 'EKF9kn', values: { 是否完成: true } }]);
});

test('按订单号勾完成：单号在「订单号」列、正文不含单号也能命中（#1207）', () => {
  const 列记录 = {
    record_id: 'rec-col',
    values: {
      待办事项: [{ type: 'text', text: '发票登记已完成，请人工检查' }],
      订单号: [{ type: 'text', text: `其他单号，${订单号}` }],
      负责人: [{ userId: 'u-test', userName: '测试负责人' }],
      是否完成: false,
    },
  };
  const 命中 = 找唯一工单([列记录], 订单号);
  assert.equal(命中.record_id, 'rec-col');
  assert.throws(() => 找唯一工单([列记录], '20261130002'), /匹配到 0 条/);
});

test('记录号干跑：只定位，不更新', () => {
  let 写次数 = 0;
  const r = 勾完成({ 记录号: 'EKF9kn', 干跑: true }, {
    列工单: () => [工单('EKF9kn', '回访 13800000001', false)],
    读表配置: () => { throw new Error('干跑不应读配置'); },
    执行: () => { 写次数 += 1; return '{"errcode":0}'; },
  });
  assert.equal(r.record_id, 'EKF9kn');
  assert.equal(r.当前完成状态, false);
  assert.equal(写次数, 0);
});
