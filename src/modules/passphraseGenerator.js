import { PASSPHRASE_WORDS } from '../data/passphraseWords.js';

function randomIndex(max, cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.getRandomValues) throw new Error('secure-random-unavailable');
  const values = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  do cryptoImpl.getRandomValues(values); while (values[0] >= limit);
  return values[0] % max;
}

export function generatePassphrase(options = {}, cryptoImpl = globalThis.crypto) {
  const settings = { words: 5, separator: '-', customSeparator: '', capitalization: 'capitalize', addNumber: true, addSpecial: false, minLength: 20, ...options };
  if (!Number.isInteger(settings.words) || settings.words < 4 || settings.words > 10) throw new Error('Word count must be from 4 to 10.');
  const separatorMap = { space: ' ', hyphen: '-', underscore: '_', period: '.' };
  const separator = settings.separator === 'custom' ? settings.customSeparator : (separatorMap[settings.separator] ?? settings.separator);
  if (typeof separator !== 'string' || [...separator].length !== 1) throw new Error('Separator must be exactly one character.');
  let value = '';
  let attempts = 0;
  do {
    const selected = [];
    while (selected.length < settings.words) {
      const word = PASSPHRASE_WORDS[randomIndex(PASSPHRASE_WORDS.length, cryptoImpl)];
      if (!selected.includes(word)) selected.push(word);
    }
    const styled = selected.map((word) => {
      if (settings.capitalization === 'capitalize') return word[0].toUpperCase() + word.slice(1);
      if (settings.capitalization === 'random') return randomIndex(2, cryptoImpl) ? word.toUpperCase() : word;
      return word.toLowerCase();
    });
    if (settings.addNumber) styled[styled.length - 1] += randomIndex(10, cryptoImpl);
    if (settings.addSpecial) styled[0] += '!@#$%&*'[randomIndex(7, cryptoImpl)];
    value = styled.join(separator);
    attempts += 1;
  } while (value.length < Number(settings.minLength || 0) && attempts < 500);
  if (value.length < Number(settings.minLength || 0)) throw new Error('The selected word count cannot satisfy this minimum length.');
  return {
    value,
    wordCount: value.split(separator).length,
    characterCount: value.length,
    entropy: Number((Math.log2(PASSPHRASE_WORDS.length) * value.split(separator).length).toFixed(1))
  };
}
