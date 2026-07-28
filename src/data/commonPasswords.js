import ROCKYOU_WORDLIST from './common-passwords-rockyou-top-100k.txt?raw';

const BUILT_IN_PASSWORDS = [
  '123456', '12345678', '123456789', '1234567890', '111111', '000000',
  'password', 'password1', 'password123', 'passw0rd', 'p@ssword', 'p@ssw0rd',
  'qwerty', 'qwerty123', 'qwertyuiop', 'abc123', 'abcdef', 'letmein',
  'welcome', 'welcome1', 'admin', 'admin123', 'administrator', 'iloveyou',
  'monkey', 'dragon', 'football', 'baseball', 'master', 'sunshine', 'princess',
  'login', 'guest', 'root', 'toor', 'changeme', 'secret', 'trustno1',
  'zaq12wsx', '1q2w3e4r', 'asdfgh', 'test123', 'user123', 'default'
];

const ROCKYOU_PASSWORDS = ROCKYOU_WORDLIST.split(/\r?\n/u).map((entry) => entry.trim().toLowerCase()).filter(Boolean);

export const COMMON_PASSWORD_SOURCE = Object.freeze({
  name: 'RockYou top 100k',
  source: 'Locally supplied rockyou.txt.gz',
  entries: ROCKYOU_PASSWORDS.length
});

export const COMMON_PASSWORDS = new Set([...BUILT_IN_PASSWORDS, ...ROCKYOU_PASSWORDS]);

export const SUBSTITUTION_MAP = {
  '@': ['a'],
  '0': ['o'],
  '1': ['i', 'l'],
  '$': ['s'],
  '3': ['e'],
  '5': ['s']
};
