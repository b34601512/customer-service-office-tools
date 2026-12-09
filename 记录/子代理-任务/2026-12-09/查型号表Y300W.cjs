'use strict';
const PW=process.env.PLAYWRIGHT_CORE_PATH||'C:/Users/b3460/.tanyu-automation/node_modules/playwright-core';
(async()=>{
 const {chromium}=require(PW);
 const ctx=await chromium.launchPersistentContext(process.env.TANYU_PROFILE||'C:/Users/b3460/.pi-edge-tanyu-live',{headless:true,channel:'msedge'});
 try{
  const page=ctx.pages()[0]||await ctx.newPage();
  await page.goto('https://agent.tanyuai.com/v2/agent-builder/table-knowledge',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForTimeout(4000);
  const 调=async(u,o)=>page.evaluate(async({u,o})=>{const x=await fetch(u,{credentials:'include',headers:{'Content-Type':'application/json'},...(o||{})});let j=null;try{j=await x.json()}catch(e){}return j},{u,o});
  let 全=[];
  for(let pi=1;pi<=12;pi++){
    const r=(await 调('/api/copilot/table-knowledge-base/table-data-paginate',{method:'POST',body:JSON.stringify({tableId:'2781657787539128428',pageIndex:pi,pageSize:100})}))?.data;
    const ds=r?.dataSource||[]; if(!ds.length)break; 全=全.concat(ds); if(全.length>=Number(r.total||0))break;
  }
  const y=全.filter(r=>/Y300W/i.test(String(r.xh_05||'')));
  console.log('总行',全.length,'Y300W行',y.length);
  const agg={};
  y.forEach(r=>{const k=[r.dp_03,r.pp_04,r.xh_05,r.zy_16].join(' | '); agg[k]=(agg[k]||0)+1;});
  Object.entries(agg).forEach(([k,n])=>console.log(n+'×',k));
  console.log('--- 抖/DEDAKJ 明细 ---');
  y.filter(r=>/抖|DEDAKJ|dedakj/i.test(String(r.dp_03||''))).forEach(r=>console.log(JSON.stringify({店:r.dp_03,品牌:r.pp_04,型号:r.xh_05,噪音:r.zy_16,标题:String(r.spbt_02||'').slice(0,40),spu:r.spu_id})));
  console.log('--- 京东自营 明细 ---');
  y.filter(r=>/自营/.test(String(r.dp_03||''))).forEach(r=>console.log(JSON.stringify({店:r.dp_03,品牌:r.pp_04,型号:r.xh_05,噪音:r.zy_16,标题:String(r.spbt_02||'').slice(0,40),spu:r.spu_id})));
 }finally{await ctx.close()}
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
