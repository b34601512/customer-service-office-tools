
const I=require("D:/硅基公司/共享/工具/TUI转图片/index.cjs");
const fs=require("fs");
(async()=>{
 const 行们=["\x1b[97m标题 \x1b[96m████\x1b[91m██\x1b[0m 尾巴","\x1b[36m青色注：400电话卡\x1b[0m"];
 const r=await I.ANSI行们转PNGAsync(行们,"D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/小样-新引擎.png",{});
 console.log(JSON.stringify(r));
 const r2=I.ANSI行们转PNG(行们,"D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/小样-新引擎-同步.png",{});
 console.log(JSON.stringify(r2));
})();
