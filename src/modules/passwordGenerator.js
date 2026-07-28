const GROUPS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  special: '!@#$%^&*()-_=+[]{};:,.?'
};

const WORD_SUBSTITUTIONS = {
  a: ['4', '@'],
  e: ['3'],
  i: ['!', '1'],
  l: ['!', '1'],
  o: ['0', '@'],
  s: ['$', '5'],
  t: ['7']
};

function excludedCharacters(settings) {
  return `${settings.excludeAmbiguous ? '{}[]()/\\\'"`~,;:.<>' : ''}${settings.excludeSimilar ? 'il1Lo0O' : ''}`;
}

export function transformIncludedWord(word, options = {}) {
  const value = String(word || '').trim();
  if (!value) return '';
  if (!/^[A-Za-z]{3,24}$/u.test(value)) throw new Error('The included word must contain 3 to 24 letters only.');

  const settings = {
    uppercase: true,
    lowercase: true,
    numbers: true,
    special: true,
    excludeAmbiguous: true,
    excludeSimilar: false,
    ...options
  };
  const excluded = excludedCharacters(settings);
  const allowed = new Set(
    Object.entries(GROUPS)
      .filter(([name]) => settings[name])
      .flatMap(([, characters]) => [...characters].filter((character) => !excluded.includes(character)))
  );

  return [...value.toLowerCase()].map((character, index) => {
    const candidates = [
      ...(index === 0 && settings.uppercase ? [character.toUpperCase()] : []),
      ...(WORD_SUBSTITUTIONS[character] || []),
      ...(settings.lowercase ? [character] : []),
      ...(settings.uppercase ? [character.toUpperCase()] : [])
    ];
    const transformed = candidates.find((candidate) => allowed.has(candidate));
    if (!transformed) throw new Error(`The letter “${character}” cannot be included with the selected character groups.`);
    return transformed;
  }).join('');
}

function secureIndex(max, cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.getRandomValues || max < 1) throw new Error('secure-random-unavailable');
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do cryptoImpl.getRandomValues(buffer); while (buffer[0] >= limit);
  return buffer[0] % max;
}

function shuffle(items, cryptoImpl) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const selected = secureIndex(index + 1, cryptoImpl);
    [items[index], items[selected]] = [items[selected], items[index]];
  }
  return items;
}

export function generatePassword(options = {}, cryptoImpl = globalThis.crypto) {
  const settings = {
    length: 20, uppercase: true, lowercase: true, numbers: true, special: true,
    excludeAmbiguous: true, excludeSimilar: false, avoidRepeats: false, requireEach: true,
    includeWord: '',
    ...options
  };
  if (!Number.isInteger(settings.length) || settings.length < 12 || settings.length > 64) throw new Error('Length must be from 12 to 64.');
  const selected = Object.entries(GROUPS).filter(([name]) => settings[name]);
  if (!selected.length) throw new Error('Select at least one character group.');
  if (settings.requireEach && settings.length < selected.length) throw new Error('Length is too short for all selected groups.');
  const excluded = excludedCharacters(settings);
  const groups = selected.map(([name, characters]) => [name, [...characters].filter((char) => !excluded.includes(char)).join('')]).filter(([, characters]) => characters);
  if (!groups.length) throw new Error('Selected exclusions removed every available character.');
  const pool = groups.map(([, characters]) => characters).join('');
  const includedWord = transformIncludedWord(settings.includeWord, settings);
  if (includedWord && settings.length < includedWord.length + 8) {
    throw new Error(`Increase the password length to at least ${includedWord.length + 8} to leave room for random characters.`);
  }
  if (settings.avoidRepeats && new Set(includedWord).size !== includedWord.length) {
    throw new Error('The transformed word repeats a character. Turn off Avoid repeats or use another word.');
  }

  const output = [];
  const usedCharacters = new Set(includedWord);
  if (settings.requireEach) {
    groups.forEach(([, characters]) => {
      if ([...includedWord].some((character) => characters.includes(character))) return;
      const character = characters[secureIndex(characters.length, cryptoImpl)];
      output.push(character);
      usedCharacters.add(character);
    });
  }
  while (output.length + includedWord.length < settings.length) {
    let character;
    let attempts = 0;
    do {
      character = pool[secureIndex(pool.length, cryptoImpl)];
      attempts += 1;
    } while (settings.avoidRepeats && usedCharacters.has(character) && attempts < 500);
    if (settings.avoidRepeats && usedCharacters.has(character)) throw new Error('Not enough unique characters for this length.');
    output.push(character);
    usedCharacters.add(character);
  }

  shuffle(output, cryptoImpl);
  if (includedWord) output.splice(secureIndex(output.length + 1, cryptoImpl), 0, includedWord);
  return output.join('');
}
