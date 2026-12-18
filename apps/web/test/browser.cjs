const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium', args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    for (const width of [1440,390]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      page.setDefaultTimeout(9000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      let calls = 0;
      const name='Browser test '+crypto.randomUUID();
      const saved=page.waitForResponse(r=>r.url().endsWith('/conversations') && r.request().method()==='POST');
      await page.route('**/api/status', route => route.fulfill({json:{
        state:'ready', model:'test', metrics:{mode:'balanced',allowed:true,cpu:10,free_mb:4096}
      }}));
      await page.route('**/api/chat', route => {
        calls++;
        if (calls===3) return route.fulfill({status:503,body:'Unavailable'});
        const delta = '**Answer** '+calls+'\n\n```js\nconst x = 1;\n```\n![test](https://example.invalid/a)<img src=x>';
        return route.fulfill({contentType:'application/x-ndjson',body:JSON.stringify({delta})+'\n{"done":true}\n'});
      });
      await page.goto('http://127.0.0.1:8000');
      await page.locator('.suggestion').first().click();
      const input = page.locator('textarea');
      assert.ok(await input.inputValue());
      await page.getByLabel('Thinking mode').selectOption('plan');
      await input.fill(name);
      await page.locator('.send').click();
      await page.locator('.answer strong').waitFor();
      const {id}=await (await saved).json();
      const url='http://127.0.0.1:8000/api/v1/conversations/'+id;
      const headers={'X-Aether':'local'};
      assert.equal((await page.request.get(url)).status(),422);
      assert.equal(await page.locator('.answer img').count(),0);
      assert.ok(await page.locator('.answer pre span').count());
      await page.getByTitle('Regenerate answer').click();
      await page.getByText('Answer 2').waitFor();
      await page.getByTitle('Regenerate answer').click();
      await page.locator('.notice').waitFor();
      await page.getByText('Answer 2').waitFor();
      await input.fill('My unsent draft');
      await page.locator('[title="New chat"]:visible').click();
      if (width < 700) await page.getByTitle('Open sidebar').click();
      await page.locator('.history').getByText(name).click();
      await page.getByText('Answer 2').waitFor();
      assert.equal(await input.inputValue(),'My unsent draft');
      await page.getByTitle('Light theme').click();
      await page.locator('.light').waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      await page.getByTitle('System status').click();
      await page.locator('dialog[open]').waitFor();
      await page.keyboard.press('Escape');
      await page.reload();
      if(width<700) await page.getByTitle('Open sidebar').click();
      const row=page.locator('.row').filter({hasText:name});
      await row.getByTitle('Rename chat').click();
      await page.getByLabel('Chat title').fill('Renamed '+name);
      await page.getByRole('button',{name:'Save',exact:true}).click();
      await page.getByText('Renamed '+name).click();
      await page.getByText('Answer 2').waitFor();
      assert.equal(await input.inputValue(),'');
      assert.equal(await page.getByLabel('Thinking mode').inputValue(),'plan');
      const download=page.waitForEvent('download');
      await page.getByTitle('Export chat as JSON').click();
      const exported=JSON.parse(require('node:fs').readFileSync(await (await download).path(),'utf8'));
      assert.equal(exported.messages.length,2);
      assert.equal(exported.messages[1].mode,'plan');
      assert.ok(!JSON.stringify(exported).includes('My unsent draft'));
      const details=await (await page.request.get(url,{headers})).json();
      assert.equal(details.messages.length,2);
      assert.equal(details.revision,3);
      assert.equal((await page.request.delete(url,{headers,data:{revision:1}})).status(),409);
      if(width<700) await page.getByTitle('Open sidebar').click();
      await row.getByTitle('Delete chat').click();
      await page.getByRole('button',{name:'Delete',exact:true}).click();
      await row.waitFor({state:'detached'});
      assert.equal((await page.request.get(url,{headers})).status(),404);
      await page.getByLabel('Temporary chat').check();
      await input.fill(name);
      await page.locator('.send').click();
      await page.getByText('Answer 4').waitFor();
      const found=await page.request.post('http://127.0.0.1:8000/api/v1/conversations/search',
        {headers,data:{query:name}});
      assert.deepEqual(await found.json(),[]);
      await page.locator('[title="New chat"]:visible').click();
      await page.route('**/api/v1/conversations',route=>route.fulfill({status:503,body:'Offline'}));
      await input.fill('Unavailable storage');
      await page.locator('.send').click();
      await page.getByText('Answer 5').waitFor();
      await page.getByText(/Reply was not saved/).waitFor();
      await page.locator('.retention').getByText('Cleared on reload').waitFor();
      assert.deepEqual(errors,[]);
      console.log(width,'passed');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
