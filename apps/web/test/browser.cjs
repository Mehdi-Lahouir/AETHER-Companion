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
      await input.fill('My first chat');
      await page.locator('.send').click();
      await page.locator('.answer strong').waitFor();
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
      await page.locator('.history').getByText('My first chat').click();
      await page.getByText('Answer 2').waitFor();
      assert.equal(await input.inputValue(),'My unsent draft');
      await page.getByTitle('Light theme').click();
      await page.locator('.light').waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      await page.getByTitle('System status').click();
      await page.locator('dialog[open]').waitFor();
      await page.keyboard.press('Escape');
      assert.deepEqual(errors,[]);
      console.log(width,'passed');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
