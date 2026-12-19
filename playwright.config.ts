import { defineConfig } from '@playwright/test';
import fs from 'fs';

const SYSTEM_CHROME = '/usr/bin/google-chrome';
const executablePath = fs.existsSync(SYSTEM_CHROME) ? SYSTEM_CHROME : undefined;

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    headless: true,
    launchOptions: {
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:3000/api/announcement',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
