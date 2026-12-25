import { defineConfig, devices } from '@playwright/test';

// Three engines at four widths. PW_CHROMIUM / PW_FIREFOX / PW_WEBKIT let a machine that
// cannot download browsers use ones it already has; PW_BROWSERS and PW_WIDTHS narrow the run.
const exe = (name) => (process.env[name] ? { launchOptions: { executablePath: process.env[name] } } : {});
const browsers = (process.env.PW_BROWSERS || 'chromium,firefox,webkit').split(',');
const widths = (process.env.PW_WIDTHS || '320,390,768,1280').split(',').map(Number);
const base = {
  chromium: { ...devices['Desktop Chrome'], ...exe('PW_CHROMIUM') },
  firefox: { ...devices['Desktop Firefox'], ...exe('PW_FIREFOX') },
  webkit: { ...devices['Desktop Safari'], ...exe('PW_WEBKIT') },
};
const projects = [];
for (const b of browsers) for (const w of widths) {
  projects.push({ name: `${b}-${w}`, use: { ...base[b], viewport: { width: w, height: 900 } } });
}
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  fullyParallel: true,
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  expect: { timeout: 15000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:4180/SeeThrough/', trace: 'retain-on-failure', serviceWorkers: 'block' },
  webServer: { command: 'node scripts/serve.mjs 4180', url: 'http://127.0.0.1:4180/SeeThrough/', reuseExistingServer: !process.env.CI },
  projects,
});
