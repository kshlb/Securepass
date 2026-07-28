import { strFromU8, unzipSync } from 'fflate';
import { analyzePassword } from './passwordAnalyzer.js';
import { validatePolicy } from './policyValidator.js';

export const SUPPORTED_FILE_EXTENSIONS = ['.xlsx', '.docx', '.csv', '.txt'];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_BATCH_FILES = 20;
export const MAX_BATCH_CANDIDATES = 10_000;
const MAX_CANDIDATE_LENGTH = 512;
const MAX_SELECTED_ARCHIVE_BYTES = 30 * 1024 * 1024;
const PASSWORD_HEADER = /(?:^|[\s_-])(?:password|passphrase|passwd|credential|secret|pin)(?:$|[\s_-])/iu;

function extensionOf(fileName) {
  const match = String(fileName || '').toLowerCase().match(/\.[^.]+$/u);
  return match?.[0] || '';
}

function normalizeCandidate(value) {
  const normalized = String(value ?? '').trim();
  return normalized && normalized.length <= MAX_CANDIDATE_LENGTH ? normalized : '';
}

function columnLabel(index) {
  let value = index + 1;
  let label = '';
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

function isPasswordHeader(value) {
  return PASSWORD_HEADER.test(String(value || '').trim());
}

function recordsFromRows(rows, fileName, locationForCell) {
  if (!rows.length) return [];
  const headers = rows[0] || [];
  const passwordColumns = headers.flatMap((header, index) => isPasswordHeader(header) ? [index] : []);
  const selectedColumns = passwordColumns.length ? passwordColumns : null;
  const firstDataRow = passwordColumns.length ? 1 : 0;
  const records = [];

  for (let rowIndex = firstDataRow; rowIndex < rows.length && records.length < MAX_BATCH_CANDIDATES; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const columns = selectedColumns || row.map((_, index) => index);
    for (const columnIndex of columns) {
      const value = normalizeCandidate(row[columnIndex]);
      if (!value) continue;
      records.push({
        fileName,
        location: locationForCell(rowIndex, columnIndex, headers[columnIndex]),
        value
      });
      if (records.length >= MAX_BATCH_CANDIDATES) break;
    }
  }
  return records;
}

export function parseDelimitedText(text, fileName = 'file.csv') {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = String(text || '').replace(/^\uFEFF/u, '');

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return recordsFromRows(rows, fileName, (rowIndex, columnIndex, header) => {
    const column = String(header || '').trim() || `Column ${columnLabel(columnIndex)}`;
    return `Row ${rowIndex + 1}, ${column}`;
  });
}

export function parsePlainText(text, fileName = 'file.txt') {
  const records = [];
  String(text || '').replace(/^\uFEFF/u, '').split(/\r?\n|\r/u).forEach((line, index) => {
    if (records.length >= MAX_BATCH_CANDIDATES) return;
    const value = normalizeCandidate(line);
    if (value) records.push({ fileName, location: `Line ${index + 1}`, value });
  });
  return records;
}

function parseXml(xml, description) {
  if (typeof DOMParser === 'undefined') throw new Error('XML parsing is unavailable in this browser.');
  const documentNode = new DOMParser().parseFromString(xml, 'application/xml');
  if (documentNode.getElementsByTagName('parsererror').length) {
    throw new Error(`${description} contains invalid XML.`);
  }
  return documentNode;
}

function elementsByLocalName(root, name) {
  return Array.from(root.getElementsByTagNameNS?.('*', name) || root.getElementsByTagName(name));
}

function textFromWordRuns(root) {
  return elementsByLocalName(root, 't').map((node) => node.textContent || '').join('');
}

function unzipSelected(buffer, selector, description) {
  let selectedBytes = 0;
  try {
    return unzipSync(new Uint8Array(buffer), {
      filter: (entry) => {
        if (!selector(entry.name)) return false;
        selectedBytes += entry.originalSize;
        if (selectedBytes > MAX_SELECTED_ARCHIVE_BYTES) {
          throw new Error(`${description} expands beyond the 30 MB safety limit.`);
        }
        return true;
      }
    });
  } catch (error) {
    if (error?.message?.includes('safety limit')) throw error;
    throw new Error(`${description} could not be opened. It may be damaged or password-protected.`);
  }
}

function parseDocx(buffer, fileName) {
  const archive = unzipSelected(buffer, (name) => name === 'word/document.xml', 'Word document');
  const documentBytes = archive['word/document.xml'];
  if (!documentBytes) throw new Error('The Word document does not contain readable document text.');
  const documentNode = parseXml(strFromU8(documentBytes), 'The Word document');
  const records = [];
  elementsByLocalName(documentNode, 'p').forEach((paragraph, index) => {
    if (records.length >= MAX_BATCH_CANDIDATES) return;
    const value = normalizeCandidate(textFromWordRuns(paragraph));
    if (value) records.push({ fileName, location: `Paragraph ${index + 1}`, value });
  });
  return records;
}

function normalizeArchivePath(base, target) {
  const raw = target.startsWith('/') ? target.slice(1) : `${base}/${target}`;
  const parts = [];
  raw.split('/').forEach((part) => {
    if (!part || part === '.') return;
    if (part === '..') parts.pop();
    else parts.push(part);
  });
  return parts.join('/');
}

function workbookSheetNames(archive) {
  const workbookBytes = archive['xl/workbook.xml'];
  const relationshipBytes = archive['xl/_rels/workbook.xml.rels'];
  if (!workbookBytes || !relationshipBytes) return new Map();
  const workbook = parseXml(strFromU8(workbookBytes), 'The Excel workbook');
  const relationships = parseXml(strFromU8(relationshipBytes), 'The Excel workbook relationships');
  const targetById = new Map(elementsByLocalName(relationships, 'Relationship').map((relationship) => [
    relationship.getAttribute('Id'),
    normalizeArchivePath('xl', relationship.getAttribute('Target') || '')
  ]));
  return new Map(elementsByLocalName(workbook, 'sheet').map((sheet) => {
    const relationshipId = Array.from(sheet.attributes).find((attribute) => attribute.localName === 'id')?.value;
    return [targetById.get(relationshipId), sheet.getAttribute('name') || 'Worksheet'];
  }).filter(([path]) => path));
}

function sharedStringsFromArchive(archive) {
  const bytes = archive['xl/sharedStrings.xml'];
  if (!bytes) return [];
  const documentNode = parseXml(strFromU8(bytes), 'The Excel shared strings table');
  return elementsByLocalName(documentNode, 'si').map((item) => textFromWordRuns(item));
}

function valueFromCell(cell, sharedStrings) {
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return textFromWordRuns(cell);
  const value = elementsByLocalName(cell, 'v')[0]?.textContent || '';
  if (type === 's') return sharedStrings[Number(value)] ?? '';
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE';
  return value;
}

function parseXlsx(buffer, fileName) {
  const archive = unzipSelected(buffer, (name) => (
    name === 'xl/workbook.xml'
    || name === 'xl/_rels/workbook.xml.rels'
    || name === 'xl/sharedStrings.xml'
    || /^xl\/worksheets\/[^/]+\.xml$/u.test(name)
  ), 'Excel workbook');
  const sharedStrings = sharedStringsFromArchive(archive);
  const sheetNameByPath = workbookSheetNames(archive);
  const worksheetPaths = Object.keys(archive).filter((name) => /^xl\/worksheets\/[^/]+\.xml$/u.test(name)).sort();
  if (!worksheetPaths.length) throw new Error('The Excel workbook does not contain a readable worksheet.');
  const records = [];

  worksheetPaths.forEach((path, sheetIndex) => {
    if (records.length >= MAX_BATCH_CANDIDATES) return;
    const sheet = parseXml(strFromU8(archive[path]), 'An Excel worksheet');
    const rows = [];
    elementsByLocalName(sheet, 'row').forEach((rowNode) => {
      const rowIndex = Math.max(0, Number(rowNode.getAttribute('r') || rows.length + 1) - 1);
      const row = rows[rowIndex] || [];
      elementsByLocalName(rowNode, 'c').forEach((cell) => {
        const reference = cell.getAttribute('r') || '';
        const letters = reference.match(/^[A-Z]+/iu)?.[0]?.toUpperCase() || '';
        let columnIndex = 0;
        for (const letter of letters) columnIndex = (columnIndex * 26) + letter.charCodeAt(0) - 64;
        columnIndex = Math.max(0, columnIndex - 1);
        row[columnIndex] = valueFromCell(cell, sharedStrings);
      });
      rows[rowIndex] = row;
    });
    const sheetName = sheetNameByPath.get(path) || `Sheet ${sheetIndex + 1}`;
    const remaining = MAX_BATCH_CANDIDATES - records.length;
    records.push(...recordsFromRows(rows, fileName, (rowIndex, columnIndex, header) => {
      const column = String(header || '').trim() || `Column ${columnLabel(columnIndex)}`;
      return `${sheetName}, Row ${rowIndex + 1}, ${column}`;
    }).slice(0, remaining));
  });
  return records;
}

export async function extractCredentialCandidates(file) {
  if (!file?.name) throw new Error('Choose a valid file to scan.');
  const extension = extensionOf(file.name);
  if (extension === '.xls' || extension === '.doc') {
    throw new Error(`${file.name}: legacy ${extension} files are not supported. Save it as ${extension}x first.`);
  }
  if (!SUPPORTED_FILE_EXTENSIONS.includes(extension)) {
    throw new Error(`${file.name}: use an XLSX, DOCX, CSV, or TXT file.`);
  }
  if (Number(file.size) > MAX_FILE_BYTES) throw new Error(`${file.name}: files must be 10 MB or smaller.`);

  if (extension === '.txt') return parsePlainText(await file.text(), file.name);
  if (extension === '.csv') return parseDelimitedText(await file.text(), file.name);
  const buffer = await file.arrayBuffer();
  return extension === '.docx' ? parseDocx(buffer, file.name) : parseXlsx(buffer, file.name);
}

function pauseForBrowser() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

export async function scanCandidateRecords(candidates, policyKey = 'corporate', onProgress = () => {}) {
  const results = [];
  const breachUnavailable = { status: 'unavailable', count: 0 };
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const analysis = analyzePassword(candidate.value, breachUnavailable);
    const policy = validatePolicy(candidate.value, analysis, breachUnavailable, policyKey);
    const localRules = policy.rules.filter((rule) => !rule.unavailable);
    results.push({
      fileName: candidate.fileName,
      location: candidate.location,
      length: analysis.checks.length,
      score: analysis.score,
      strength: analysis.strength,
      isCommon: analysis.isCommon,
      policyName: policy.policyName,
      policyPassed: localRules.every((rule) => rule.passed)
    });
    if ((index + 1) % 100 === 0) {
      onProgress(index + 1, candidates.length);
      await pauseForBrowser();
    }
  }
  onProgress(candidates.length, candidates.length);
  return results;
}

export async function scanCredentialFiles(files, policyKey = 'corporate', onProgress = () => {}) {
  const selectedFiles = Array.from(files || []);
  if (!selectedFiles.length) throw new Error('Choose at least one file to scan.');
  if (selectedFiles.length > MAX_BATCH_FILES) throw new Error(`Choose no more than ${MAX_BATCH_FILES} files at once.`);

  const candidates = [];
  let truncated = false;
  for (const file of selectedFiles) {
    const extracted = await extractCredentialCandidates(file);
    const remaining = MAX_BATCH_CANDIDATES - candidates.length;
    candidates.push(...extracted.slice(0, remaining));
    if (extracted.length > remaining || candidates.length >= MAX_BATCH_CANDIDATES) truncated = true;
    if (candidates.length >= MAX_BATCH_CANDIDATES) break;
  }
  if (!candidates.length) throw new Error('No non-empty credential candidates were found in the selected files.');

  const results = await scanCandidateRecords(candidates, policyKey, onProgress);
  return {
    results,
    truncated,
    summary: {
      files: selectedFiles.length,
      candidates: results.length,
      common: results.filter((result) => result.isCommon).length,
      policyFailures: results.filter((result) => !result.policyPassed).length
    }
  };
}
