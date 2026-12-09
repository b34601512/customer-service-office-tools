'use strict';
const PW='C:/Users/b3460/.tanyu-automation/node_modules/playwright-core';
(async()=>{
 const {chromium}=require(PW);
 const ctx=await chromium.launchPersistentContext('C:/Users/b3460/.pi-edge-tanyu-live',{headless:true,channel:'msedge'});
 try{
  const page=ctx.pages()[0]||await ctx.newPage();
  await page.goto('https://agent.tanyuai.com/v2/agent-builder',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForTimeout(3000);
  const r=await page.evaluate(async ()=>{
    const x=await fetch('/api/kbe/v1/knowledge-card/page',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({pageNo:1,pageSize:10000})});
    return x.json();
  });
  const rows=(r&&r.data&&r.data.results)||[];
  console.log('total',r&&r.data&&r.data.total,'rows',rows.length);
  const hit=rows.filter(c=>String(c.title||'').includes('Y300W-DEDAKJ'));
  console.log('hit',hit.length);
  for(const c of hit) console.log(JSON.stringify({id:c.id,title:c.title,shops:(c.includeCondition&&c.includeCondition.shop||[]).map(x=>x.thirdShopId),open:c.ifOpen,ts:c.lastUpdatedAt,content:(c.content||[]).map(x=>x.content&&x.content.split('\n')[1])}).slice(0,1200));
 }finally{await ctx.close()}
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
