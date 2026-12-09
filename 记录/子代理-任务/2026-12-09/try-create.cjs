'use strict';
const fs=require('fs');
const PW='C:/Users/b3460/.tanyu-automation/node_modules/playwright-core';
const payload=JSON.parse(fs.readFileSync('D:/硅基公司/员工/09.探域专员·殷素素/任务/2026-12-09-922-Y300W/newcard-payload.json','utf8'));
payload.protocolVersion='20261130';
payload.content=payload.content.map((c,i)=>({content:c.content,index:i+1}));
(async()=>{
 const {chromium}=require(PW);
 const ctx=await chromium.launchPersistentContext('C:/Users/b3460/.pi-edge-tanyu-live',{headless:true,channel:'msedge'});
 try{
  const page=ctx.pages()[0]||await ctx.newPage();
  await page.goto('https://agent.tanyuai.com/v2/agent-builder',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForTimeout(4000);
  const r=await page.evaluate(async (body)=>{
    const x=await fetch('/api/kbe/v1/knowledge-card/save',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    let j=null; try{j=await x.json()}catch(e){}
    return {http:x.status,json:j};
  }, payload);
  console.log(JSON.stringify(r).slice(0,500));
  const id=r.json&&r.json.data&&(r.json.data.id||r.json.data);
  if(id){
    await page.waitForTimeout(1500);
    const d=await page.evaluate(async (id)=>{const x=await fetch('/api/kbe/v1/knowledge-card/detail?id='+encodeURIComponent(id),{credentials:'include'});return x.json()},id);
    console.log('detail',JSON.stringify({id:d&&d.data&&d.data.id,title:d&&d.data&&d.data.title,shops:(d&&d.data&&d.data.includeCondition&&d.data.includeCondition.shop||[]).map(x=>x.thirdShopId),open:d&&d.data&&d.data.ifOpen}).slice(0,800));
  }
 }finally{await ctx.close()}
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
