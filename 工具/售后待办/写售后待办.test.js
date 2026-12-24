// 写售后待办.cjs 的单测：只验判定与正文（不读写表、不触网）。
// 跑：node --test "D:/桌面/木婉清/工具/售后待办/写售后待办.test.js"
// 锁的事：#779——「组长值班（底色 null）」不许被二次判定拒掉；真没人时仍硬报错。
const test = require('node:test');
const assert = require('node:assert');
const { 读此刻值班, 派单说明, 解析参数, 构造记录 } = require('./写售后待办.cjs');

const 配置 = {
  分组名单: {
    售后: {
      李某某: { userId: 'u-李某某', userName: '李某某（售后组长）' },
      柯某某: { userId: 'u-柯某某', userName: '柯某某（售后客服）' },
    },
  },
  颜色分组: { '#BDD7EE': '售后' },
  组长: { 售后: '李某某' },
};
// 组长没有底色、也不在「当日有色人员」里 —— 正是 #779 的病根场景
const 报告 = {
  当日有色人员: [{ 姓名: '柯某某', 底色: '#BDD7EE', 班次: '晚班' }],
  当日班次映射: { 李某某: { employeeName: '李某某', normalizedShift: '早班', backgroundColor: '' } },
};

test('组长在班（底色 null）：判得出组长，不再被二次判定拒掉', () => {
  const r = 读此刻值班({ 配置, 报告, 当前时间: new Date('2026-11-08T09:00:00') });
  assert.equal(r.found, true);
  assert.equal(r.userName, '李某某（售后组长）');
  assert.equal(r.userId, 'u-李某某');
  assert.equal(r.底色, null);
  assert.match(r.理由, /组长/);
});

test('带底色值班人在班：判得出那个人', () => {
  const r = 读此刻值班({ 配置, 报告, 当前时间: new Date('2026-11-08T19:30:00') });
  assert.equal(r.found, true);
  assert.equal(r.userId, 'u-柯某某');
  assert.equal(r.底色, '#BDD7EE');
});

test('真没人此刻在班：硬报错，不返回兜底人', () => {
  assert.throws(
    () => 读此刻值班({ 配置, 报告, 当前时间: new Date('2026-11-08T23:30:00') }),
    /挑不到唯一售后值班人/
  );
});

test('派单说明：组长与普通值班各一句，都说得出依据', () => {
  assert.match(派单说明('李某某（售后组长）', '值班（组长在班）'), /组长值班/);
  assert.match(派单说明('柯某某（售后客服）', '值班（排班表此刻在班）'), /此刻在岗值班/);
});

// #1206：订单号/店铺可选列（售后工作程序化留痕）
test('解析参数：--订单号/--店铺 可选、去空白；不给就不出现', () => {
  const 旧 = 解析参数(['--content', '处理订单']);
  assert.equal(旧.订单号, undefined);
  assert.equal(旧.店铺, undefined);
  const 新 = 解析参数(['--content', '处理订单', '--订单号', ' 5127918912318034243 ', '--店铺', ' dedakj旗舰店（天猫）']);
  assert.equal(新.订单号, '5127918912318034243');
  assert.equal(新.店铺, 'dedakj旗舰店（天猫）');
});

test('解析参数：--订单号/--店铺 缺值、以 -- 开头、重复给都报错', () => {
  assert.throws(() => 解析参数(['--content', 'x', '--订单号']), /订单号 后面要有单号/);
  assert.throws(() => 解析参数(['--content', 'x', '--订单号', '--店铺', '店']), /订单号 后面要有单号/);
  assert.throws(() => 解析参数(['--content', 'x', '--店铺']), /店铺 后面要有店名/);
  assert.throws(() => 解析参数(['--content', 'x', '--店铺', '--dry-run']), /店铺 后面要有店名/);
  assert.throws(() => 解析参数(['--content', 'x', '--订单号', 'A', '--订单号', 'B']), /只能给一次/);
  assert.throws(() => 解析参数(['--content', 'x', '--店铺', 'A', '--店铺', 'B']), /只能给一次/);
});

test('构造记录：不传订单号/店铺时不写这两个键（旧调用兼容）', () => {
  const rec = 构造记录({ content: '处理订单', ownerId: 'u1', ownerName: '李某某（售后组长）', deadline: '2026-12-22 16:00:00', 优先级: '一般' });
  assert.equal(Object.prototype.hasOwnProperty.call(rec.values, '订单号'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(rec.values, '店铺'), false);
  assert.deepEqual(rec.values.待办事项, [{ type: 'text', text: '处理订单' }]);
});

test('构造记录：传了订单号/店铺就按表格式写 [{type,text}]', () => {
  const rec = 构造记录({ content: '处理订单', ownerId: 'u1', ownerName: '李某某（售后组长）', deadline: '2026-12-22 16:00:00', 优先级: '一般', 订单号: '5127918912318034243', 店铺: 'dedakj旗舰店（天猫）' });
  assert.deepEqual(rec.values.订单号, [{ type: 'text', text: '5127918912318034243' }]);
  assert.deepEqual(rec.values.店铺, [{ type: 'text', text: 'dedakj旗舰店（天猫）' }]);
});

// #1207：按列填——正文里的订单号/店铺自动拆进对应列，待办事项里不再重复写
test('构造记录：正文含订单号/店铺且没传列 → 自动拆进列并从待办事项删掉', () => {
  const rec = 构造记录({
    content: '拼多多03店 订单261103-***********0996：发票登记已完成，请人工检查。',
    ownerId: 'u1', ownerName: '李某某（售后组长）', deadline: '2026-12-22 16:00:00', 优先级: '一般',
  });
  assert.deepEqual(rec.values.订单号, [{ type: 'text', text: '261103-***********0996' }]);
  assert.deepEqual(rec.values.店铺, [{ type: 'text', text: '拼多多03店' }]);
  assert.equal(rec.values.待办事项[0].text, '发票登记已完成，请人工检查。');
});

test('构造记录：传了列也把正文里重复的单号/店名删掉（多单号保留全部）', () => {
  const rec = 构造记录({
    content: '核实发票登记是否正确：天猫1店 3316547894021020291（454.00）、3316535979013002199（448.00）。',
    ownerId: 'u1', ownerName: '李某某（售后组长）', deadline: '2026-12-22 16:00:00', 优先级: '一般',
    订单号: '3316547894021020291，3316535979013002199', 店铺: '天猫1店',
  });
  assert.deepEqual(rec.values.订单号, [{ type: 'text', text: '3316547894021020291，3316535979013002199' }]);
  assert.deepEqual(rec.values.店铺, [{ type: 'text', text: '天猫1店' }]);
  assert.doesNotMatch(rec.values.待办事项[0].text, /3316547894021020291|3316535979013002199|天猫1店/);
  assert.match(rec.values.待办事项[0].text, /454\.00/);
});

test('构造记录：运单号/服务单号/税号/18位售后编号不当订单号，留在正文', () => {
  const rec = 构造记录({
    content: '快递理赔1单：3666419005704321（京东2店｜服务单47758648008｜退款¥59｜韵达428199868686819）已登记。',
    ownerId: 'u1', ownerName: '李某某（售后组长）', deadline: '2026-12-22 16:00:00', 优先级: '一般',
  });
  assert.deepEqual(rec.values.订单号, [{ type: 'text', text: '3666419005704321' }]);
  assert.deepEqual(rec.values.店铺, [{ type: 'text', text: '京东2店' }]);
  const 正文 = rec.values.待办事项[0].text;
  assert.match(正文, /428199868686819/);
  assert.match(正文, /47758648008/);
  assert.doesNotMatch(正文, /3666419005704321|京东2店/);
});

