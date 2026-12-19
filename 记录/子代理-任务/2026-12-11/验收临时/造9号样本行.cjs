// 验收用：用与 tests/售前接待量与导出.test.js 测店铺页相同的合成数据源，
// 生成店铺对比页 renderFull 的 ANSI 行，存样本文件供改前/改后对照（不写进项目仓库）。
const fs = require("fs");
const path = require("path");
const 项目根 = "D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新";
const { createTotalPage, createComparePage } = require(path.join(项目根, "src/cli/tui/pages/reports.js"));
const 数据源 = require(path.join(项目根, "scripts/报表引擎/数据源.cjs"));
const 小蟹路径 = path.join(项目根, "scripts/读小蟹平均响应.cjs");

const 表头 = ["客服姓名","客服岗位","店铺名称","平台","销售额","询单人数","下单人数","接待会话量","响应总秒数","3分钟内响应会话量","满意评价量","评价量","接待人数","统计开始日","统计结束日"];
const COL = Object.fromEntries(表头.map((h,i)=>[h,i]));
const 结束日 = 数据源.T2日期();
const 开始 = new Date(结束日+"T00:00:00"); 开始.setDate(开始.getDate()-8);
const 开始日 = `${开始.getFullYear()}-${String(开始.getMonth()+1).padStart(2,"0")}-${String(开始.getDate()).padStart(2,"0")}`;
function 造行(名,岗,店,人数,会话){
  const r=new Array(15).fill(null);
  r[COL.客服姓名]=名; r[COL.客服岗位]=岗; r[COL.店铺名称]=店; r[COL.平台]="天猫";
  r[COL.销售额]=1000; r[COL.询单人数]=10; r[COL.下单人数]=2;
  r[COL.接待会话量]=会话; r[COL.响应总秒数]=会话*10; r[COL["3分钟内响应会话量"]]=会话;
  r[COL.满意评价量]=5; r[COL["评价量"]]=5; r[COL.接待人数]=人数;
  r[COL.统计开始日]=开始日; r[COL.统计结束日]=结束日;
  return r;
}
const rows=[造行("甲","售前","天猫1店",317,999),造行("乙","售后","天猫1店",null,911),造行("丙","售前","天猫2店",173,888),造行("丁","售后","天猫2店",null,733)];
const 原读明细=数据源.读明细, 原读快照=数据源.读快照目录, 原小蟹=require.cache[小蟹路径];
require.cache[小蟹路径]={id:小蟹路径,filename:小蟹路径,loaded:true,exports:{读按月:()=>({期:{},按人:[],备注:""})}};
数据源.读明细=()=>({rows,col:COL}); 数据源.读快照目录=()=>[];
try{
  const app假={columns:160,contentHeight:4000,requestRender(){}};
  const 页面=createTotalPage();
  页面.onEnter();
  const 全=页面.renderFull(app假);
  // 客服对比页（key 6）：含 400电话接待量 卡
  try{
    const 对比页=createComparePage();
    if(对比页.onEnter) 对比页.onEnter();
    const 全2=对比页.renderFull(app假);
    fs.writeFileSync("D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/9号样本-客服对比页-ANSI行.json", JSON.stringify(全2), "utf8");
    const strip2=(s)=>String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g,"");
    console.log("==客服对比页行数",全2.length);
    全2.forEach((l,i)=>{ const pp=strip2(l); if(pp.includes("400")||/\x1b\[/.test(l)) console.log("对比",i,JSON.stringify(pp.slice(0,140)),"ANSI:",JSON.stringify(l.slice(0,220))); });
  }catch(e){ console.log("客服对比页生成失败",e && e.stack || e); }
  const outPath="D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/9号样本-ANSI行.json";
  fs.writeFileSync(outPath, JSON.stringify(全), "utf8");
  const strip=(s)=>String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g,"");
  console.log("行数",全.length);
  全.forEach((l,i)=>{ const p=strip(l); if(p.trim()) console.log(i, JSON.stringify(p.slice(0,120))); });
  // 含 ANSI 多色行清单（供抽查定位）
  全.forEach((l,i)=>{ if(/\x1b\[/.test(l)) console.log("ANSI",i,JSON.stringify(l.slice(0,200))); });
} finally {
  数据源.读明细=原读明细; 数据源.读快照目录=原读快照;
  if(原小蟹) require.cache[小蟹路径]=原小蟹; else delete require.cache[小蟹路径];
}
