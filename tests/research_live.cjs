// Run via stdin in the browser image with a provisioned local chat model.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage();
  const api='http://127.0.0.1:8000/api/v1/library';
  const headers={'X-Aether':'local'};
  const saved=[];
  const names=['Orion','Vega'].map(prefix=>prefix+crypto.randomUUID().replaceAll('-','').slice(0,10));
  const dates=['June','July'];
  try {
    for(const [i,name] of names.entries()){
      const response=await page.request.post(api,{headers,data:{
        name:name+'.txt',content:name+' delivery is scheduled for '+dates[i]+' 2028.'
      }});
      assert.ok(response.ok());
      saved.push((await response.json()).id);
    }
    const calls=[];
    page.on('request',req=>{if(req.method()==='POST') calls.push(new URL(req.url()).pathname);});
    await page.goto('http://127.0.0.1:8000');
    const input=page.getByLabel('Message',{exact:true});
    await input.fill('/research When will '+names[0]+' and '+names[1]+' be delivered? Cite each date separately.');
    await input.press('Enter');
    const panel=page.getByRole('dialog',{name:'Document library'});
    const run=panel.getByText('Run research',{exact:true});
    await run.waitFor({timeout:225000});
    assert.deepEqual(calls,['/api/v1/research/plan']);
    // Limit retrieval to unique fixture terms regardless of the model's proposed keywords.
    const fields=panel.locator('.phrase input');
    while(await fields.count()>2) await panel.getByTitle('Remove phrase').last().click();
    if(await fields.count()===1) await panel.getByText('Add phrase').click();
    for(const [i,name] of names.entries()) await fields.nth(i).fill(name);
    await run.click();
    await panel.getByText(/Open each citation|No supported answer|No matching passages/).waitFor({timeout:255000});
    assert.deepEqual(calls,['/api/v1/research/plan','/api/v1/library/search','/api/v1/library/search',
      '/api/v1/skills/file-search/answer']);
    for(const [i,name] of names.entries()){
      const point=panel.locator('article').filter({hasText:name+'.txt'}).first();
      await point.locator('summary').click({timeout:5000});
      assert.ok((await point.locator('mark').innerText()).includes(dates[i]));
    }
    console.log('Live plan, review, two searches and both source citations passed.');
  } finally {
    try {
      const removed=await Promise.all(saved.map(id=>page.request.delete(api+'/'+id,{headers})));
      assert.ok(removed.every(response=>response.ok()));
    } finally {await browser.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
