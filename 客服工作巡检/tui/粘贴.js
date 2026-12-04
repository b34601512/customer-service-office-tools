// 粘贴通道：让 bracketed paste（Windows Terminal 的「粘贴」）整段进备注框，而不是被逐键拆散。
//
// 为什么需要这一层：共享框架 tuiApp.js 是「按字符分发按键」的——粘贴一段多行中文进来，
//   换行会被当成一个个 Enter（在写备注弹窗里 Enter＝保存，等于粘一半就把备注存了）。
//   框架是别的项目也在用的，不许为这一个项目改；所以在**本项目的应用实例**上包一层输入解析：
//     起标 \x1b[200~ … 止标 \x1b[201~ 之间的内容整段归一（\r\n、\r → \n）后当一次「paste」键发下去。
//   其余字节原样交回框架，方向键/Esc/Ctrl+C 的行为一个字都不变。
//
// 还要先让终端知道本程序支持 bracketed paste（\x1b[?2004h），否则终端根本不会包这层标记。
//   终端不支持时（老控制台）：整块里带换行＋正文的，同样按一次粘贴处理——这是中文录入的主要后路。
const { StringDecoder } = require("node:string_decoder");

const 起标 = "\x1b[200~";
const 止标 = "\x1b[201~";
const 开码 = "\x1b[?2004h";
const 关码 = "\x1b[?2004l";

function 归一(文本) {
  return String(文本 ?? "").replace(/\r\n?/g, "\n");
}

/**
 * 给应用装上粘贴解析（同一个应用只装一次）。
 * @param {object} app TUI应用 实例（有 消费输入 / 分发按键 / output / page）
 */
function 装(app) {
  if (!app || app.贴通道已装) return app;
  app.贴通道已装 = true;

  const 原消费 = app.消费输入.bind(app);
  const 解码 = new StringDecoder("utf8");
  let 粘贴中 = false;
  let 暂存 = "";

  // 把一整段粘贴交给当前页；页面用 handleKey("paste", app) 接住，正文在 app.粘贴文本
  const 派 = (文) => {
    if (!文) return;
    app.粘贴文本 = 归一(文);
    try {
      const 页 = app.page;
      if (页 && typeof 页.handleKey === "function" && 页.handleKey("paste", app) === true) {
        app.requestRender();
      }
    } finally {
      app.粘贴文本 = "";
    }
  };

  app.消费输入 = (块) => {
    let 文 = typeof 块 === "string" ? 块 : 解码.write(块);
    for (;;) {
      if (粘贴中) {
        const 止 = 文.indexOf(止标);
        if (止 < 0) {
          暂存 += 文;
          return;
        }
        暂存 += 文.slice(0, 止);
        文 = 文.slice(止 + 止标.length);
        粘贴中 = false;
        const 整段 = 暂存;
        暂存 = "";
        派(整段);
        continue;
      }
      const 起 = 文.indexOf(起标);
      if (起 >= 0) {
        if (起 > 0) 原消费(Buffer.from(文.slice(0, 起), "utf8"));
        文 = 文.slice(起 + 起标.length);
        粘贴中 = true;
        continue;
      }
      if (文) {
        // 没带标记的终端：一块里既有换行又有正文＝一次粘贴（单按 Enter 的 "\r" 不算）
        if (/[\r\n]/.test(文) && /[^\r\n]/.test(文)) 派(文);
        else 原消费(Buffer.from(文, "utf8"));
      }
      return;
    }
  };

  // 进备用屏后再开粘贴模式；退出时（app.stop）关掉，别把模式留给终端里的下一个程序
  try {
    app.output.write(开码);
  } catch {
    /* 输出流已关：不影响按键 */
  }
  const 原停 = typeof app.stop === "function" ? app.stop.bind(app) : null;
  if (原停) {
    app.stop = () => {
      try {
        app.output.write(关码);
      } catch {
        /* 已经关了就算了 */
      }
      原停();
    };
  }
  return app;
}

module.exports = { 装, 归一, 起标, 止标, 开码, 关码 };
