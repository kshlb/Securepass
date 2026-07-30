import { expect, test } from '@playwright/test';

const DEMO_PASSWORD = 'Demo-Violet-47!River';
const ACCOUNT_PASSWORD = 'Online-account-password!2026';

function verifiedUser(email = 'demo@securepass.test') {
  return {
    id: `user-${email}`,
    email,
    email_confirmed_at: '2026-07-29T00:00:00.000Z',
    user_metadata: { display_name: email.startsWith('second') ? 'Second User' : 'Demo User' }
  };
}

async function mockNetwork(page) {
  let currentUser = verifiedUser();
  await page.route('https://api.pwnedpasswords.com/range/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/plain', body: `${'A'.repeat(35)}:0` });
  });
  await page.route('https://securepass-test.supabase.co/auth/v1/**', async (route) => {
    const request = route.request();
    const url = request.url();
    const body = request.postDataJSON?.() || {};
    if (url.includes('/signup?')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: { id: 'pending-user', email: body.email } })
      });
      return;
    }
    if (url.includes('grant_type=password')) {
      currentUser = verifiedUser(body.email);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          expires_in: 3600,
          user: currentUser
        })
      });
      return;
    }
    if (url.endsWith('/logout')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    if (url.endsWith('/user')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(currentUser) });
      return;
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
}

async function login(page, email = 'demo@securepass.test') {
  await page.getByLabel('Email address').first().fill(email);
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNT_PASSWORD);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.locator('#app-shell')).toBeVisible();
}

async function fillAduNames(page) {
  await page.locator('#adu-first-name').fill('Amina');
  await page.locator('#adu-last-name').fill('Saleh');
}

async function fillGeneratorNames(page) {
  await page.locator('#generator-first-name').fill('Amina');
  await page.locator('#generator-last-name').fill('Saleh');
}

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
  await page.goto('/');
});

test('signs up with email verification', async ({ page }) => {
  await page.getByRole('tab', { name: 'Sign up' }).click();
  await page.getByLabel('Display name').fill('Demo User');
  await page.locator('#signup-email').fill('demo@securepass.test');
  await page.locator('#signup-password').fill(ACCOUNT_PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#auth-status')).toHaveText('Check your email to verify your account.');
  await expect(page.getByRole('button', { name: 'Forgot password?' })).toHaveCount(0);
});

test('logs in, analyzes under ADU, and stores no credential', async ({ page }) => {
  await login(page);
  await fillAduNames(page);
  await page.getByLabel('Password or passphrase').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await expect(page.locator('#results')).toBeVisible();
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  expect(storage).not.toContain(DEMO_PASSWORD);
});

test('creates an encrypted QR and WhatsApp message with the PIN but not the password', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await fillGeneratorNames(page);
  await page.getByRole('button', { name: 'Generate password' }).click();
  const generatedPassword = await page.getByLabel('Generated password').inputValue();
  await page.getByRole('button', { name: 'Create QR' }).click();

  await expect(page.locator('#handoff-qr')).toHaveAttribute('data-ready', 'true');
  const pin = await page.locator('#handoff-code-value').textContent();
  const whatsappUrl = await page.locator('#share-handoff-whatsapp').getAttribute('href');
  const message = new URL(whatsappUrl).searchParams.get('text');
  expect(message).toContain('#handoff=');
  expect(message).toContain(`PIN: ${pin}`);
  expect(message).toContain('Expires in 5 minutes');
  expect(message).not.toContain(generatedPassword);
});

test('keeps local history separate by verified account ID', async ({ page }) => {
  await login(page);
  await fillAduNames(page);
  await page.getByLabel('Password or passphrase').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('#history-body tr')).toHaveCount(1);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await login(page, 'second@securepass.test');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('#history-body tr')).toHaveCount(0);
});

test('remains usable at a narrow mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await expect(page.getByRole('button', { name: 'Analyze', exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
