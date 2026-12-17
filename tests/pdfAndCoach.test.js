import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { extractTextFromPdfBuffer } from '../src/pdfParser.js';
import { generateCoachSuggestions } from '../src/llmCoach.js';

function createMinimalPdfBuffer(text) {
  const streamContent = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const compressed = zlib.deflateSync(Buffer.from(streamContent, 'latin1'));
  const header = '%PDF-1.4\n1 0 obj\n<< /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n';
  const footer = '\nendstream\nendobj\n%%EOF';
  return Buffer.concat([
    Buffer.from(header, 'latin1'),
    compressed,
    Buffer.from(footer, 'latin1')
  ]);
}

test('extractTextFromPdfBuffer parses FlateDecode PDF streams', () => {
  const pdfBuf = createMinimalPdfBuffer('CH Udaya Kumar - Python Java React Docker');
  const extracted = extractTextFromPdfBuffer(pdfBuf);
  assert.match(extracted, /CH Udaya Kumar - Python Java React Docker/);
});

test('extractTextFromPdfBuffer rejects non-PDF buffers', () => {
  assert.throws(() => extractTextFromPdfBuffer(Buffer.from('not a pdf')), /Invalid PDF file/);
});

test('generateCoachSuggestions works offline with Built-in Smart Engine', async () => {
  const res = await generateCoachSuggestions({
    mode: 'bullets',
    resumeText: 'Java, Spring Boot, Python, OpenCV, Git',
    jdText: 'Need Java, Spring Boot, Docker, and PostgreSQL.',
    company: 'Atlassian',
    role: 'SWE Intern',
    provider: 'builtin'
  });

  assert.equal(res.engine, 'Built-in Smart Engine');
  assert.match(res.content, /Docker|PostgreSQL/);
});

test('generateCoachSuggestions supports optional Gemini BYOK provider', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: '• Built Spring Boot APIs integrated with Docker.' }] } }]
    })
  });

  const res = await generateCoachSuggestions({
    mode: 'bullets',
    resumeText: 'Java, Spring Boot',
    jdText: 'Java, Spring Boot, Docker',
    company: 'Stripe',
    role: 'Backend Intern',
    provider: 'gemini',
    apiKey: 'test-key',
    fetchImpl: mockFetch
  });

  assert.equal(res.engine, 'Gemini AI (BYOK)');
  assert.match(res.content, /Spring Boot APIs/);
});
