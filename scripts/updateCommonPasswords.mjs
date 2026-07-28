import { createReadStream } from 'node:fs';
import { access, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';

const sourcePath = process.argv[2];
const limit = 100_000;
const outputUrl = new URL('../src/data/common-passwords-rockyou-top-100k.txt', import.meta.url);

if (!sourcePath) {
  throw new Error('Usage: pnpm update:wordlist <path-to-rockyou.txt-or-rockyou.txt.gz>');
}

await access(sourcePath);
const fileStream = createReadStream(sourcePath);
const input = sourcePath.toLowerCase().endsWith('.gz') ? fileStream.pipe(createGunzip()) : fileStream;
input.setEncoding('latin1');

const entries = new Set();
const lines = createInterface({ input, crlfDelay: Infinity });

for await (const line of lines) {
  const normalized = line.trim().toLowerCase();
  if (!normalized || normalized.length > 128 || normalized.includes('\0')) continue;
  entries.add(normalized);
  if (entries.size >= limit) {
    lines.close();
    input.destroy();
    fileStream.destroy();
    break;
  }
}

if (entries.size !== limit || !entries.has('123456789') || !entries.has('password')) {
  throw new Error(`RockYou import failed integrity checks: collected ${entries.size.toLocaleString()} valid unique entries.`);
}

await writeFile(fileURLToPath(outputUrl), `${[...entries].join('\n')}\n`, 'utf8');
process.stdout.write(`Wrote the first ${entries.size.toLocaleString()} unique normalized RockYou passwords.\n`);
