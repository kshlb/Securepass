import { describe, expect, it } from 'vitest';
import {
  HANDOFF_EXPIRY_MS,
  createCredentialHandoff,
  createWhatsAppShareUrl,
  decryptCredentialHandoff,
  getHandoffToken,
  hasHandoffToken
} from '../src/modules/credentialHandoff.js';

describe('encrypted credential handoff', () => {
  const input = {
    service: 'ADU account',
    username: '1076543',
    password: 'Temporary!Password2026',
    receiverUrl: 'https://securepass.example/receive'
  };

  it('keeps credential values out of the URL and decrypts with the separate code', async () => {
    const handoff = await createCredentialHandoff(input, { now: 1_000_000 });
    expect(handoff.url).toContain('#handoff=');
    expect(handoff.url).not.toContain(input.password);
    expect(handoff.url).not.toContain(input.username);
    expect(handoff.url).not.toContain(input.service);
    expect(handoff.url).not.toContain(handoff.code);
    expect(handoff.code).toMatch(/^\d{4}$/u);
    expect(hasHandoffToken(handoff.url)).toBe(true);
    expect(getHandoffToken(handoff.url)).not.toBe('');

    const opened = await decryptCredentialHandoff(handoff.url, handoff.code, { now: 1_001_000 });
    expect(opened).toMatchObject({
      service: input.service,
      username: input.username,
      password: input.password,
      expiresAt: 1_000_000 + HANDOFF_EXPIRY_MS
    });
  });

  it('rejects incorrect codes and expired handoffs', async () => {
    const handoff = await createCredentialHandoff(input, { now: 2_000_000 });
    const first = handoff.code[0] === '0' ? '1' : '0';
    const wrongCode = `${first}${handoff.code.slice(1)}`;
    await expect(decryptCredentialHandoff(handoff.url, wrongCode, { now: 2_001_000 })).rejects.toThrow('handoff-code-incorrect');
    await expect(
      decryptCredentialHandoff(handoff.url, handoff.code, { now: 2_000_000 + HANDOFF_EXPIRY_MS + 1 })
    ).rejects.toThrow('handoff-expired');
  });

  it('allows loopback HTTP for local preview but rejects remote insecure receivers', async () => {
    const local = await createCredentialHandoff({
      ...input,
      receiverUrl: 'http://127.0.0.1:4173/?preview=true#old'
    }, { now: 3_000_000 });
    expect(local.url).toMatch(/^http:\/\/127\.0\.0\.1:4173\/#handoff=/u);

    await expect(createCredentialHandoff({
      ...input,
      receiverUrl: 'http://securepass.example/'
    }, { now: 3_000_000 })).rejects.toThrow('handoff-receiver-invalid');
  });

  it('shares the encrypted link and PIN through WhatsApp without exposing the password', async () => {
    const handoff = await createCredentialHandoff(input, { now: 4_000_000 });
    const shareUrl = new URL(createWhatsAppShareUrl(handoff.url, handoff.code));
    const message = shareUrl.searchParams.get('text');

    expect(shareUrl.origin).toBe('https://wa.me');
    expect(message).toContain(handoff.url);
    expect(message).toContain(`PIN: ${handoff.code}`);
    expect(message).toContain('Expires in 5 minutes');
    expect(message).not.toContain(input.password);
    expect(message).not.toContain(input.username);
    expect(() => createWhatsAppShareUrl('https://securepass.example/', handoff.code)).toThrow('handoff-invalid');
    expect(() => createWhatsAppShareUrl(handoff.url, '123')).toThrow('handoff-code-invalid');
  });
});
