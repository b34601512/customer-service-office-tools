
const fs=require("fs");
const A=require("D:/硅基公司/共享/工具/TUI转图片/ansi.cjs");
const R=require("D:/硅基公司/共享/工具/TUI转图片/render.cjs");
const 行们=JSON.parse(fs.readFileSync("D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/9号样本-客服对比页-ANSI行.json","utf8"));
function 采样点(行号,第几个块,说明,期望hex按类){
  const 段=A.解析段(行们[行号]); let x=0,块=0;
  for(const s of 段){ for(const ch of s.t){ const w=R.宽(ch); if(ch==="█"){ 块++; if(块===第几个块){ const px=Math.round((8+x*9+4)*2), py=Math.round((8+行号*22+11)*2); console.log(JSON.stringify({行号,列:x,块序:第几个块,说明,类:s.cls,期望:期望hex按类,px,py})); return; } } x+=w; } }
  console.log("NOTFOUND",行号,说明);
}
采样点(2,1,"对比页第2行甲转化率青柱(96)","#34e2e2");
采样点(2,26,"对比页第2行甲业绩绿柱首块(92,甲25块后第26块)","#8ae234");
采样点(3,1,"对比页第3行丙转化率红柱(91,最差)","#ef2929");
采样点(26,1,"400电话卡乙行青柱首块(96)","#34e2e2");
采样点(27,1,"400电话卡丁行红柱首块(91)","#ef2929");
采样点(28,3,"400电话卡邓某某青柱第3块(96)","#34e2e2");
console.log(JSON.stringify({行号:0,列:0,说明:"背景(左上角)",期望:"#2e3436",px:3,py:3}));
