import { jsPDF } from 'jspdf';

export function sanitizeAnalysisForExport(result) {
  if (!result) throw new Error('no-analysis');
  return {
    analysisTimestamp: String(result.analysisTimestamp || new Date().toISOString()),
    score: Number(result.score),
    strength: String(result.strength),
    length: Number(result.length),
    entropyEstimate: Number(result.entropyEstimate),
    policyName: String(result.policyName),
    policyPassed: Boolean(result.policyPassed),
    policyRules: Array.isArray(result.policyRules) ? result.policyRules.map((item) => ({ label: String(item.label), passed: Boolean(item.passed), unavailable: Boolean(item.unavailable) })) : [],
    breachStatus: ['found', 'not-found', 'unavailable'].includes(result.breachStatus) ? result.breachStatus : 'unavailable',
    breachCount: Number(result.breachCount || 0),
    detectedPatternCategories: Array.isArray(result.detectedPatternCategories) ? result.detectedPatternCategories.map(String) : [],
    recommendations: Array.isArray(result.recommendations) ? result.recommendations.map(String) : []
  };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function exportAnalysisJSON(result) {
  const sanitized = sanitizeAnalysisForExport(result);
  const date = sanitized.analysisTimestamp.slice(0, 10);
  downloadBlob(new Blob([JSON.stringify(sanitized, null, 2)], { type: 'application/json' }), `securepass-analysis-${date}.json`);
  return sanitized;
}

export function exportHistoryJSON(records) {
  const sanitized = records.map((record) => ({
    id: String(record.id), timestamp: String(record.timestamp), mode: String(record.mode),
    length: Number(record.length), score: Number(record.score), strength: String(record.strength),
    policyName: String(record.policyName), policyPassed: Boolean(record.policyPassed), breachStatus: String(record.breachStatus)
  }));
  downloadBlob(new Blob([JSON.stringify(sanitized, null, 2)], { type: 'application/json' }), `securepass-history-${new Date().toISOString().slice(0, 10)}.json`);
  return sanitized;
}

export function exportAnalysisPDF(result) {
  const data = sanitizeAnalysisForExport(result);
  const document = new jsPDF({ unit: 'pt', format: 'a4' });
  const left = 54;
  let y = 62;
  const line = (text, size = 10, color = [40, 54, 48]) => {
    document.setFontSize(size);
    document.setTextColor(...color);
    const lines = document.splitTextToSize(text, 485);
    document.text(lines, left, y);
    y += lines.length * (size + 4);
  };
  document.setFillColor(12, 28, 22);
  document.rect(0, 0, 595, 112, 'F');
  document.setTextColor(116, 231, 169);
  document.setFontSize(11);
  document.text('PRIVATE SECURITY ASSESSMENT', left, 45);
  document.setTextColor(255, 255, 255);
  document.setFontSize(27);
  document.text('SecurePass analysis', left, 80);
  y = 145;
  line(new Date(data.analysisTimestamp).toLocaleString(), 9, [95, 111, 104]);
  y += 8;
  line(`${data.strength} · ${data.score}/100`, 22, [18, 76, 48]);
  line(`Length: ${data.length} characters   |   Estimated entropy: ${data.entropyEstimate} bits`, 11);
  y += 16;
  line(`Policy: ${data.policyName} — ${data.policyPassed ? 'PASS' : 'FAIL'}`, 14);
  data.policyRules.forEach((item) => line(`${item.passed ? 'PASS' : item.unavailable ? 'UNAVAILABLE' : 'FAIL'}  ${item.label}`, 9));
  y += 14;
  line('Breach status', 14);
  line(data.breachStatus === 'found' ? `Found in known breach data ${data.breachCount.toLocaleString()} times.` : data.breachStatus === 'not-found' ? 'No match found in the known breach database.' : 'Breach status unavailable; exposure has not been ruled out.', 10);
  y += 14;
  line('Detected risk categories', 14);
  line(data.detectedPatternCategories.length ? data.detectedPatternCategories.join(', ') : 'No obvious pattern categories detected.', 10);
  y += 14;
  line('Recommendations', 14);
  data.recommendations.forEach((recommendation, index) => line(`${index + 1}. ${recommendation}`, 10));
  y = Math.max(y + 24, 720);
  line('Privacy statement', 11, [18, 76, 48]);
  line('This sanitized report excludes passwords, passphrases, generated credentials, hashes, hash prefixes, and hash suffixes.', 8, [95, 111, 104]);
  line('Results and guessing times are estimates for education and are not a guarantee that any credential is safe.', 8, [95, 111, 104]);
  document.save(`securepass-analysis-${data.analysisTimestamp.slice(0, 10)}.pdf`);
  return data;
}
