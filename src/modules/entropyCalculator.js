export function estimateCharacterPool(password) {
  let pool = 0;
  if (/[a-z]/u.test(password)) pool += 26;
  if (/[A-Z]/u.test(password)) pool += 26;
  if (/\d/u.test(password)) pool += 10;
  if (/[^A-Za-z0-9\s]/u.test(password)) pool += 33;
  if (/\s/u.test(password)) pool += 1;
  return pool;
}

export function formatGuessTime(seconds) {
  if (!Number.isFinite(seconds) || seconds > 3.154e25) return 'many quadrillions of years';
  if (seconds < 1) return 'less than a second';
  const units = [
    ['year', 31_536_000], ['day', 86_400], ['hour', 3_600], ['minute', 60], ['second', 1]
  ];
  const [name, size] = units.find(([, unitSize]) => seconds >= unitSize) || units.at(-1);
  const amount = Math.max(1, Math.round(seconds / size));
  return `${amount.toLocaleString()} ${name}${amount === 1 ? '' : 's'}`;
}

export function calculateEntropy(password, patterns = [], isCommon = false) {
  const poolSize = estimateCharacterPool(password);
  const rawEntropy = poolSize > 1 ? password.length * Math.log2(poolSize) : 0;
  const penaltyWeights = {
    'repeated-characters': 12, 'repeated-blocks': 18, sequence: 14, keyboard: 18,
    year: 5, date: 8, 'single-category': 7, 'predictable-substitution': 15,
    'common-prefix': 8, 'common-suffix': 5
  };
  const penalty = patterns.reduce((sum, pattern) => sum + (penaltyWeights[pattern.category] || 4), 0) + (isCommon ? 35 : 0);
  const entropy = Math.max(0, Math.min(rawEntropy, rawEntropy - penalty));
  const guessesPerSecond = 10_000_000_000;
  const seconds = (2 ** Math.min(entropy, 120)) / guessesPerSecond / 2;
  return {
    poolSize,
    rawEntropy: Number(rawEntropy.toFixed(1)),
    entropy: Number(entropy.toFixed(1)),
    guessSeconds: seconds,
    guessTime: formatGuessTime(seconds)
  };
}
