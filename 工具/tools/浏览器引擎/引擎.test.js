const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const 引擎 = require('./index.js');

const 假页 = (url) => ({
  已关: false,
  url: () => url,
  去过: null,
  isClosed() { return this.已关; },
  async goto(u) { this.去过 = u; },
  async bringToFront() {},
});

test('sleep：到点就返回', async () => {
  const t0 = Date.now();
  await 引擎.sleep(30);
  assert.ok(Date.now() - t0 >= 25);
});

test('isPortFree：占着的端口 = false，放开后 = true', async () => {
  const server = net.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  assert.equal(await 引擎.isPortFree(port), false);
  await new Promise((r) => server.close(r));
  assert.equal(await 引擎.isPortFree(port), true);
});

test('acquireDebugPort：首选端口被占就往后挪；连续 20 个都占就报错', async () => {
  assert.equal(await 引擎.acquireDebugPort(9110, async (p) => p === 9112), 9112);
  await assert.rejects(() => 引擎.acquireDebugPort(9110, async () => false), /连续 20 个都被占用/);
});

test('firstPage：同域的已开页复用（只 goto，不新开），不同域才开新页', async () => {
  const 老页 = 假页('https://example.com/a');
  let 新开 = 0;
  const context = {
    pages: () => [老页],
    newPage: async () => { 新开 += 1; return 假页('about:blank'); },
  };
  const 复用 = await 引擎.firstPage(context, 'https://example.com/b');
  assert.equal(复用, 老页);
  assert.equal(老页.去过, 'https://example.com/b');
  assert.equal(新开, 0);

  const 新的 = await 引擎.firstPage(context, 'https://other.example.org/x');
  assert.equal(新开, 1);
  assert.equal(新的.去过, 'https://other.example.org/x');
});

test('firstPage：没传地址就返回第一张开着的页；一张都没有才开新页', async () => {
  const 页 = 假页('about:blank');
  assert.equal(await 引擎.firstPage({ pages: () => [页], newPage: async () => 假页('x') }, ''), 页);
  const 空 = { pages: () => [], newPage: async () => 假页('about:blank') };
  assert.equal((await 引擎.firstPage(空, '')).url(), 'about:blank');
});

test('构造置前脚本：含端口精确匹配与 Win32 前台 API', () => {
  const 脚本 = 引擎.构造置前脚本(9442);
  assert.match(脚本, /--remote-debugging-port=' \+ \$port/);
  assert.match(脚本, /ShowWindowAsync/);
  assert.match(脚本, /SetForegroundWindow/);
  assert.match(脚本, /BringWindowToTop/);
  assert.match(脚本, /\$port = 9442/);
  assert.equal(引擎.构造置前脚本(0), '');
  assert.equal(引擎.构造置前脚本('abc'), '');
});

test('置前浏览器窗口：调 PowerShell 用 windowsHide 不弹黑窗；OK=true、NO/抛错=false', () => {
  let 看到 = null;
  const 真 = 引擎.置前浏览器窗口(9442, { 执行: (脚本, 选项) => { 看到 = { 脚本, 选项 }; return 'OK\r\n'; } });
  assert.equal(真, true);
  assert.equal(看到.选项.windowsHide, true, 'PowerShell 必须 windowsHide，不弹黑窗');
  assert.match(看到.脚本, /\$port = 9442/);
  assert.equal(引擎.置前浏览器窗口(9442, { 执行: () => 'NO\n' }), false);
  assert.equal(引擎.置前浏览器窗口(9442, { 执行: () => { throw new Error('ps 挂了'); } }), false, '失败不抛错');
  assert.equal(引擎.置前浏览器窗口(0), false, '非法端口直接 false');
});

test('firstPage：给了端口时复用页/新建页后都调置前', async () => {
  const 调用 = [];
  const 假置前 = (端口) => { 调用.push(端口); return true; };
  const 老页 = 假页('https://example.com/a');
  const context = { pages: () => [老页], newPage: async () => 假页('about:blank') };
  await 引擎.firstPage(context, 'https://example.com/b', 9442, 假置前);
  await 引擎.firstPage(context, 'https://other.example.org/x', 9442, 假置前);
  assert.deepStrictEqual(调用, [9442, 9442], '复用已有页与新建页都要置前');
});

test('创建：不传 chromium 直接报错（避免各项目壳里忘注入）', () => {
  assert.throws(() => 引擎.创建({ log: () => {} }), /需要传 chromium/);
});

test('attachStoreBrowser：端口上没有调试服务 → 返 null（不猜、不乱接）', async () => {
  const { attachStoreBrowser } = 引擎.创建({ log: () => {}, chromium: { connectOverCDP: async () => { throw new Error('不该走到这'); } } });
  const r = await attachStoreBrowser({ profileDir: 'D:/不存在的店铺profile', port: 59999 });
  assert.equal(r, null);
});

const 薄壳根 = path.join(__dirname, '..', '..');
// 22 号已转军师岗，原「后台售后服务单分析」项目也不在 木婉清 工具目录了；
// 24/25/26 同样已各自迁走。只对真实存在的薄壳做断言：目录回来会自动重新纳入，
// 全撤走则明确 skip（别让一个已撤项目把全量测试永远钉红）。
const 薄壳 = [
  '22.后台售后服务单分析/src/engine/browser.js',
  '平台退款复查/src/engine/browser.js',
  '京东换货登记核查/src/engine/browser.js',
  '后台申诉/src/engine/browser.js',
].filter((f) => fs.existsSync(path.join(薄壳根, f)));

test('反向断言：现有项目的 engine/browser.js 只能是薄壳（不许再自带拉起逻辑）', {
  skip: 薄壳.length === 0 ? '22/24/25/26 项目都不在 工具/ 目录（已迁走/撤掉），没有壳可断言' : false,
}, () => {
  for (const f of 薄壳) {
    const 源 = fs.readFileSync(path.join(薄壳根, f), 'utf8');
    assert.ok(/tools\/浏览器引擎/.test(源), `${f} 应 require 共享引擎`);
    assert.ok(!/spawn\(/.test(源), `${f} 里还在自己 spawn 浏览器，应调用共享引擎`);
    assert.ok(!/execFileSync/.test(源), `${f} 里还在自己查进程，应调用共享引擎`);
    assert.ok(!/remote-debugging-port=/.test(源), `${f} 里还在自己拼启动参数，应调用共享引擎`);
  }
});
