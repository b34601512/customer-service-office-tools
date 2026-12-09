const fs=require("fs"),os=require("os"),path=require("path");
const { 读快照 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/数据快照");

const 根=fs.mkdtempSync(path.join(os.tmpdir(),"22-8h-"));
const w=(r,d)=>{const f=path.join(根,r);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(d));};
w("project-config/stores.json",{platforms:{pdd:{label:"拼多多",stores:[{key:"pdd01",name:"拼多多一店"}]}}});
const 时=new Date(Date.now()-8*3600*1000).toISOString();
w("runtime/pdd/概览-pdd01.json",{checkedAt:时,risk:{"24小时内将逾期订单数":0,"24小时内平台同意退款":0},filters:{待商家处理:1}});
w("runtime/pdd/待商家处理-pdd01.json",{store:"pdd01",checkedAt:时,alerts:[]});
const j=读快照(根);
const 秒=Math.max(...j.店行.map(x=>Date.parse(x.数据时间)).filter(Number.isFinite).map(t=>Math.floor((Date.now()-t)/1000)));console.log("数据时间",j.店行.map(x=>x.数据时间),"最旧秒",秒,"8h",8*3600);
fs.rmSync(根,{recursive:true,force:true});
