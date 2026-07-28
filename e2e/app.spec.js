import { expect, test } from '@playwright/test';

const DEMO_PASSWORD = 'Demo-Violet-47!River';
const PROFILE_PASSWORD = 'Local-profile-password!2026';

async function createLocalProfile(page, {
  name = 'Demo User',
  email = 'demo@securepass.local',
  password = PROFILE_PASSWORD
} = {}) {
  await page.getByRole('tab', { name: 'Sign up' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email address').last().fill(email);
  await page.getByLabel('Local profile password').fill(password);
  await page.getByRole('button', { name: /Create local profile/i }).click();
  await expect(page.getByRole('heading', { name: /Stronger passwords/i })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route('https://api.pwnedpasswords.com/range/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/plain', body: `${'A'.repeat(35)}:0` });
  });
  await page.goto('/');
  await createLocalProfile(page);
});

test('creates, signs out, and logs into a browser-only profile', async ({ page }) => {
  await expect(page.locator('#account-email')).toHaveText('demo@securepass.local');
  const persisted = await page.evaluate(() => localStorage.getItem('securepass-local-users-v1'));
  expect(persisted).not.toContain(PROFILE_PASSWORD);
  expect(persisted).toContain('verifier');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Open a local profile' })).toBeVisible();
  await page.getByLabel('Email address').first().fill('demo@securepass.local');
  await page.getByLabel('Password', { exact: true }).fill(PROFILE_PASSWORD);
  await page.getByRole('button', { name: /Log in securely/i }).click();
  await expect(page.getByRole('heading', { name: /Stronger passwords/i })).toBeVisible();
});

test('analyzes a fake password and resets without storing it', async ({ page }) => {
  await page.getByLabel('Password or passphrase').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Analyze securely' }).click();
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#policy-badge')).toContainText(/Pass|Fail/);
  await expect(page.locator('#breach-badge')).toHaveText('No match found');
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  expect(storage).not.toContain(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Reset workspace' }).click();
  await expect(page.getByLabel('Password or passphrase')).toHaveValue('');
  await expect(page.locator('#results')).toBeHidden();
});

test('flags a top-list common password', async ({ page }) => {
  await page.getByLabel('Password or passphrase').fill('123456789');
  await page.getByLabel('Security policy').selectOption('basic');
  await page.getByRole('button', { name: 'Analyze securely' }).click();
  await expect(page.locator('#reduction-list')).toContainText('local common-password list');
  await expect(page.locator('#policy-list .fail', { hasText: '100,000-password common list' })).toBeVisible();
});

test('switches theme and generates both credential types', async ({ page }) => {
  await page.getByLabel('Color theme').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await page.getByRole('button', { name: 'Generate password' }).click();
  await expect(page.getByLabel('Generated password')).not.toHaveValue('');
  await page.getByRole('button', { name: 'Generate passphrase' }).click();
  await expect(page.getByLabel('Generated passphrase')).not.toHaveValue('');
});

test('includes a transformed memorable word in a generated password', async ({ page }) => {
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await page.getByLabel('Word to include (optional)').fill('magic');
  await page.getByRole('button', { name: 'Generate password' }).click();
  await expect(page.getByLabel('Generated password')).toHaveValue(/M4g!c/u);
  await expect(page.locator('#password-generated-stats')).toContainText('Includes M4g!c');
});

test('creates an encrypted QR handoff and decrypts it in the receiver', async ({ page }) => {
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await page.getByRole('button', { name: 'Generate password' }).click();
  const generatedPassword = await page.getByLabel('Generated password').inputValue();

  await expect(page.locator('#credential-handoff')).toBeVisible();
  await page.getByLabel('Student ID or username').fill('1076543');
  await expect(page.getByLabel('SecurePass receiver website')).toHaveValue('http://127.0.0.1:4173/');
  await page.getByRole('button', { name: 'Create encrypted QR code' }).click();

  const canvas = page.locator('#handoff-qr');
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  const containsQrPixels = await canvas.evaluate((element) => {
    const context = element.getContext('2d');
    const pixels = context.getImageData(0, 0, element.width, element.height).data;
    return pixels.some((value, index) => index % 4 !== 3 && value < 240);
  });
  expect(containsQrPixels).toBe(true);

  const code = await page.locator('#handoff-code-value').textContent();
  const receiverUrl = await page.locator('#preview-handoff').getAttribute('href');
  expect(receiverUrl).toContain('#handoff=');

  const receiverPage = await page.context().newPage();
  await receiverPage.goto(receiverUrl);
  await expect(receiverPage.getByRole('heading', { name: 'Receive your new credential' })).toBeVisible();
  await expect(receiverPage).not.toHaveURL(/handoff=/u);
  await receiverPage.getByLabel('8-character handoff code').fill(code);
  await receiverPage.getByRole('button', { name: 'Open credential' }).click();

  await expect(receiverPage.locator('#handoff-received')).toBeVisible();
  await expect(receiverPage.locator('#handoff-service-value')).toHaveText('ADU account');
  await expect(receiverPage.locator('#handoff-username-value')).toHaveText('1076543');
  await expect(receiverPage.getByLabel('Temporary password')).toHaveValue(generatedPassword);
  await receiverPage.close();
});

test('exports sanitized JSON', async ({ page }) => {
  await page.getByLabel('Password or passphrase').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Analyze securely' }).click();
  await expect(page.locator('#results')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^securepass-analysis-\d{4}-\d{2}-\d{2}\.json$/u);
  const path = await download.path();
  const content = await import('node:fs/promises').then(({ readFile }) => readFile(path, 'utf8'));
  expect(content).not.toContain(DEMO_PASSWORD);
  expect(content).not.toMatch(/"(?:password|hash|prefix|suffix)"/iu);
});

test('keeps sanitized history separate for each local profile', async ({ page }) => {
  await page.getByLabel('Password or passphrase').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Analyze securely' }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('#history-body tr')).toHaveCount(1);
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  expect(storage).not.toContain(DEMO_PASSWORD);
  expect(storage).not.toMatch(/SHA-?1|hash|prefix|suffix/iu);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await createLocalProfile(page, { name: 'Second User', email: 'second@securepass.local' });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('#history-body tr')).toHaveCount(0);
});

test('remains usable at a narrow mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole('heading', { name: /Stronger passwords/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analyze securely' })).toBeVisible();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate password' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
