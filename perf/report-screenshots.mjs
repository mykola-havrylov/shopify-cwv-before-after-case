/*
 * Renders the Performance summary of stored Lighthouse results (score gauge, final screenshot
 * and lab metrics) to PNG files for the README, in the light theme. Reads committed JSON only
 * and runs no Lighthouse.
 * Usage: node perf/report-screenshots.mjs
 */
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as chromeLauncher from 'chrome-launcher';
import { generateReport } from 'lighthouse';
import puppeteer from 'puppeteer-core';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs', 'screenshots');
const SHOTS = [
  { source: 'perf/results/final-baseline/home-mobile.json', output: 'home-mobile-baseline.png' },
  { source: 'perf/results/final-main/home-mobile.json', output: 'home-mobile-main.png' },
];
const VIEWPORT = { width: 960, height: 4000, deviceScaleFactor: 2 };
const PADDING = 8;

async function measure(page) {
  return page.evaluate(() => {
    const category = globalThis.document.querySelector('#performance');
    const top = category.querySelector('.lh-category-header').getBoundingClientRect();
    const bottom = category.querySelector('.lh-metrics-container').getBoundingClientRect();
    const box = category.getBoundingClientRect();
    return { x: box.left, y: top.top, width: box.width, height: bottom.bottom - top.top };
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: chromeLauncher.Launcher.getInstallations()[0],
    headless: true,
    args: ['--no-first-run'],
  });

  try {
    const pages = [];
    for (const shot of SHOTS) {
      const lhr = JSON.parse(await readFile(path.join(ROOT, shot.source), 'utf8'));
      const page = await browser.newPage();
      await page.setViewport(VIEWPORT);
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
      await page.setContent(generateReport(lhr, 'html'), { waitUntil: 'load' });
      await page.waitForSelector('#performance .lh-metrics-container');
      await page.addStyleTag({ content: '.lh-metrics-toggle__label { visibility: hidden; }' });
      pages.push({ shot, page, box: await measure(page) });
    }

    const width = Math.ceil(Math.max(...pages.map(({ box }) => box.width))) + 2 * PADDING;
    const height = Math.ceil(Math.max(...pages.map(({ box }) => box.height))) + 2 * PADDING;
    for (const { shot, page, box } of pages) {
      const file = path.join(OUT_DIR, shot.output);
      await page.screenshot({ path: file, clip: { x: box.x - PADDING, y: box.y - PADDING, width, height } });
      console.log(`${shot.source} -> ${path.relative(ROOT, file)} (${width}×${height} CSS px)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
