
const fs=require("fs");
const path=require("path");
const 项目根="D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新";
const {文本行截图Async}=require(path.join(项目根,"scripts/报表引擎/画图.cjs"));
const 行们=JSON.parse(fs.readFileSync("D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/9号样本-客服对比页-ANSI行.json","utf8"));
const strip=(s)=>String(s??"").replace(/\x1b\[[0-9;]*[A-Za-z]/g,"");
const 纯文本=行们.map(l=>strip(l).replace(/\s+$/u,""));
while(纯文本.length && 纯文本[纯文本.length-1].trim()==="") 纯文本.pop();
console.log("纯文本行数",纯文本.length,"最长",Math.max(...纯文本.map(s=>[...s].reduce((w,ch)=>w+(ch.charCodeAt(0)>255?2:1),0))));
文本行截图Async(纯文本,"D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/9号-改前-客服对比页.png",{标题:"客服对比数据"}).then(p=>console.log("OK",p)).catch(e=>{console.error(e);process.exit(1)});
