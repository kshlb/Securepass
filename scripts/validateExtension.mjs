import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const extensionDirectory = resolve(scriptDirectory, '../dist');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function requireFile(relativePath) {
  await access(resolve(extensionDirectory, relativePath));
}

const manifest = JSON.parse(await readFile(resolve(extensionDirectory, 'manifest.json'), 'utf8'));
assert(manifest.manifest_version === 3, 'The extension must use Manifest V3.');
assert(!manifest.permissions || manifest.permissions.length === 0, 'Unexpected browser permission requested.');
assert(
  JSON.stringify(manifest.host_permissions) === JSON.stringify([
    'https://api.pwnedpasswords.com/*',
    'https://*.supabase.co/*'
  ]),
  'The extension may only request HIBP and Supabase host permissions.'
);

await Promise.all([
  requireFile('index.html'),
  requireFile(manifest.action.default_popup),
  requireFile(manifest.background.service_worker),
  ...Object.values(manifest.icons).map(requireFile),
  ...Object.values(manifest.action.default_icon).map(requireFile)
]);

const indexHtml = await readFile(resolve(extensionDirectory, 'index.html'), 'utf8');
const popupHtml = await readFile(resolve(extensionDirectory, manifest.action.default_popup), 'utf8');
assert(!/<script\b[^>]*\bsrc=["']https?:/iu.test(indexHtml), 'Remote scripts are not allowed.');
assert(!/<link\b[^>]*\bhref=["']https?:/iu.test(indexHtml), 'Remote stylesheets are not allowed.');
assert(!/<script\b[^>]*\bsrc=["']https?:/iu.test(popupHtml), 'Remote popup scripts are not allowed.');
assert(!/<link\b[^>]*\bhref=["']https?:/iu.test(popupHtml), 'Remote popup stylesheets are not allowed.');

console.log('Extension package validated: compact popup, Manifest V3, local code, HIBP and Supabase host access.');
