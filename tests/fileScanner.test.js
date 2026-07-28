import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  extractCredentialCandidates,
  parseDelimitedText,
  parsePlainText,
  scanCandidateRecords
} from '../src/modules/fileScanner.js';

describe('file scanner text parsers', () => {
  it('prefers password-labelled CSV columns', () => {
    const records = parseDelimitedText([
      'email,password,note',
      'alex@example.com,123456789,primary',
      'sam@example.com,"M4g!c,Cherry",secondary'
    ].join('\n'), 'accounts.csv');

    expect(records).toEqual([
      { fileName: 'accounts.csv', location: 'Row 2, password', value: '123456789' },
      { fileName: 'accounts.csv', location: 'Row 3, password', value: 'M4g!c,Cherry' }
    ]);
  });

  it('scans all non-empty CSV cells when no credential header exists', () => {
    const records = parseDelimitedText('alpha,beta\ngamma,delta', 'values.csv');
    expect(records).toHaveLength(4);
    expect(records[0].location).toBe('Row 1, alpha');
    expect(records[3].value).toBe('delta');
  });

  it('treats non-empty TXT lines as candidates', () => {
    expect(parsePlainText('first\n\n second \r\nthird', 'list.txt')).toEqual([
      { fileName: 'list.txt', location: 'Line 1', value: 'first' },
      { fileName: 'list.txt', location: 'Line 3', value: 'second' },
      { fileName: 'list.txt', location: 'Line 4', value: 'third' }
    ]);
  });
});

describe('file scanner privacy and limits', () => {
  it('returns sanitized security metadata without the candidate value', async () => {
    const [result] = await scanCandidateRecords([
      { fileName: 'list.txt', location: 'Line 8', value: '123456789' }
    ], 'corporate');

    expect(result.isCommon).toBe(true);
    expect(result.policyPassed).toBe(false);
    expect(result).not.toHaveProperty('value');
    expect(JSON.stringify(result)).not.toContain('123456789');
  });

  it('rejects legacy Office formats with modern-format guidance', async () => {
    await expect(extractCredentialCandidates({ name: 'old-list.xls', size: 10 })).rejects.toThrow('.xlsx');
    await expect(extractCredentialCandidates({ name: 'old-list.doc', size: 10 })).rejects.toThrow('.docx');
  });

  it('rejects oversized files before reading them', async () => {
    await expect(extractCredentialCandidates({
      name: 'large.txt',
      size: MAX_FILE_BYTES + 1,
      text: () => { throw new Error('should not read'); }
    })).rejects.toThrow('10 MB or smaller');
  });
});
