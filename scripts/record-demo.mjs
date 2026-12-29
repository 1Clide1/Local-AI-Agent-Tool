/* global document */
// Records a short demo of the running app: which computer it is on, and one question with its answer.
// Saves one picture every 250 ms. Used by the automatic tests on GitHub, to show that the app works on every system.
// Usage: node scripts/record-demo.mjs <folder> [address]
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { PORT } from './port.mjs';

const [folder = 'demo', address = `http://localhost:${PORT}`] = process.argv.slice(2);
const FRAME_MS = 250;
const ANSWER_MS = 5 * 60_000;
const QUESTION = 'Run the command "uname -sr" and tell me which operating system this is.';

mkdirSync(folder, { recursive: true });
// After the first answer, the app offers to put itself on the desktop and on a phone. These windows open after some seconds, and would then
// cover the page in the middle of the recording.
const answered = await fetch(`${address}/api/settings`, { method: 'PUT', headers: { 'x-harness': '1', 'content-type': 'application/json' }, body: JSON.stringify({ desktopAsked: true, phoneAsked: true }) });
if (!answered.ok) throw new Error(`The settings could not be changed: ${answered.status}`);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
// The welcome animation has its own place in the app, and would only make this longer.
await page.addInitScript(() => localStorage.setItem('welcomed', 'yes'));
await page.goto(address);

let isRecording = true;
let frames = 0;
const recording = (async () => {
  while (isRecording) {
    const name = `${String(++frames).padStart(5, '0')}.jpg`;
    await page.screenshot({ path: path.join(folder, name), type: 'jpeg', quality: 85 }).catch(() => frames--);
    await page.waitForTimeout(FRAME_MS);
  }
})();

try {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Models', exact: true }).click();
  await page.getByText('Features on this computer').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'New chat', exact: true }).first().click();
  const box = page.getByLabel('Message', { exact: true });
  await box.pressSequentially(QUESTION, { delay: 25 });
  await page.waitForFunction(() => {
    const send = [...document.querySelectorAll('.composer .primary')].at(-1);
    return send && !send.disabled;
  }, null, { timeout: ANSWER_MS });
  await box.press('Enter');
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await stop.waitFor({ timeout: 10_000 });
  const deadline = Date.now() + ANSWER_MS;
  while ((await stop.count()) && Date.now() < deadline) {
    const yes = page.locator('.prompt .choices button').first();
    if (await yes.count()) {
      await page.waitForTimeout(1500); // long enough to read the question in the recording
      await yes.click().catch(() => undefined);
    }
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(5000);
  console.log((await page.locator('.log').innerText()).trim());
} finally {
  isRecording = false;
  await recording;
  await page.screenshot({ path: path.join(folder, 'last.png') });
  await browser.close();
}
console.log(`${frames} pictures in ${folder}`);
