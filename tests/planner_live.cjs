// Run from stdin in the Docker browser image with the app and default chat model ready.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const goal={id:'g',title:'Prepare an astronomy exhibit',kind:'goal',status:'todo',
      priority:'normal',due:null,description:'Private details'};
    const booking={...goal,id:'t',title:'Confirm venue booking',kind:'task',due:'2001-01-01',priority:'high'};
    const project={title:'Sample project',id:'sample',revision:2,items:[goal,booking],
      description:'Private project',entries:[{title:'Private note'}]};
    const writes=[],requests=[];
    await page.route('**/api/v1/workspace**',route=>{
      if(route.request().method()==='GET') return route.fulfill({json:[project]});
      writes.push(route.request().url());
      return route.abort();
    });
    page.on('request',req=>{
      if(req.method()==='POST') requests.push({url:new URL(req.url()).pathname,body:req.postDataJSON()});
    });
    await page.goto('http://127.0.0.1:8000');
    const input=page.getByLabel('Message',{exact:true});
    await input.fill('/planner');
    await input.press('Enter');
    const panel=page.getByRole('dialog',{name:'Personal workspace'});
    const button=name=>panel.getByRole('button',{name,exact:true});
    await panel.getByLabel('Planning project').selectOption('sample');
    await panel.getByLabel('Available minutes').fill('45');
    for(const box of await panel.getByRole('checkbox').all()) await box.check();
    assert.equal(requests.length,0);
    await button('Generate plan').click();
    await button('Save schedule to journal').waitFor({timeout:225000});
    assert.ok(await button('Save schedule to journal').isEnabled());
    assert.match(await panel.locator('.panel').filter({has:page.locator('.time')}).first().innerText(),/Confirm venue booking/);
    await button('Discard plan').click();
    await button('AI planner').click();
    await panel.getByLabel('Planning project').selectOption('sample');
    await button('Break down a goal').click();
    await panel.getByLabel('Open goal').selectOption('g');
    await button('Generate plan').click();
    await button('Approve tasks').waitFor({timeout:225000});
    assert.ok(await button('Approve tasks').isEnabled());
    await button('Discard plan').click();
    assert.deepEqual(requests.map(r=>r.url),['/api/v1/planner/day','/api/v1/planner/goal']);
    assert.ok(!JSON.stringify(requests).includes('Private'));
    assert.equal(requests[1].body.items.length,1);
    assert.deepEqual(writes,[]);
    console.log('Live schedule and goal breakdown passed. Both discarded without workspace writes.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
