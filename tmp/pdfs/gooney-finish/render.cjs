const { chromium } = require('../../../.dc3-build/node_modules/playwright');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

async function render() {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1800, height: 999 } });
    page.on('pageerror', console.error);
    page.on('console', (message) => {
      if (message.type() === 'error') console.error(message.text());
    });
    await page.goto(pathToFileURL(require('node:path').resolve('hero.html')).href);
    await page.waitForFunction(() => window.heroReady === true, { timeout: 55000 });
    const hero = await page.locator('canvas').evaluate((canvas) => {
      const preview = document.createElement('canvas');
      preview.width = 900;
      preview.height = 500;
      preview.getContext('2d').drawImage(canvas, 0, 0, 900, 500);
      return { jpeg: canvas.toDataURL('image/jpeg', .96), preview: preview.toDataURL('image/png') };
    });
    fs.writeFileSync('hero.jpg', Buffer.from(hero.jpeg.split(',')[1], 'base64'));
    fs.writeFileSync('hero-preview.png', Buffer.from(hero.preview.split(',')[1], 'base64'));
  } finally {
    await browser.close();
  }
}
render().catch((error) => { console.error(error); process.exitCode = 1; });
