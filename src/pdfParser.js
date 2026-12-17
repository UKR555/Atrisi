import zlib from 'node:zlib';

function decodePdfLiteral(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;

    if (next === 'n') { out += '\n'; i += 1; }
    else if (next === 'r') { out += '\r'; i += 1; }
    else if (next === 't') { out += '\t'; i += 1; }
    else if (next === 'b') { out += '\b'; i += 1; }
    else if (next === 'f') { out += '\f'; i += 1; }
    else if (next === '(' || next === ')' || next === '\\') {
      out += next;
      i += 1;
    } else if (/[0-7]/.test(next)) {
      const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)[0];
      const code = parseInt(oct, 8);
      if (code >= 32 && code <= 126) {
        out += String.fromCharCode(code);
      } else if (code === 1 || code === 136 || code === 149) {
        out += ' • ';
      } else if (code === 150 || code === 151) {
        out += '-';
      }
      i += oct.length;
    } else {
      out += next;
      i += 1;
    }
  }
  return out;
}

function extractTextFromContentStream(streamText) {
  const lines = [];
  // Match text-showing operators (Tj / TJ) and line-moving operators (Td / TD / T* / ')
  const opRegex = /(\[(?:[^[\]]|\([^()\\]*(?:\\.[^()\\]*)*\))*\])\s*TJ|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]|T\*/gs;
  let currentLine = '';

  const flushLine = () => {
    const trimmed = currentLine.replace(/\s+/g, ' ').trim();
    if (trimmed) lines.push(trimmed);
    currentLine = '';
  };

  for (const match of streamText.matchAll(opRegex)) {
    if (match[1]) {
      // TJ array: [(part1)-200(part2)16(part3)]
      const arrayBody = match[1].slice(1, -1);
      const tokenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|(-?\d+(?:\.\d+)?)/g;
      for (const tok of arrayBody.matchAll(tokenRegex)) {
        if (tok[1] !== undefined) {
          currentLine += decodePdfLiteral(tok[1]);
        } else if (tok[2] !== undefined) {
          const kern = Number(tok[2]);
          if (kern <= -120) {
            currentLine += ' ';
          }
        }
      }
    } else if (match[2] !== undefined) {
      // Single string Tj
      currentLine += decodePdfLiteral(match[2]);
    } else if (match[4] !== undefined) {
      // Td / TD with dy != 0 starts a new line
      const dy = Number(match[4]);
      if (Math.abs(dy) >= 2) {
        flushLine();
      } else if (Number(match[3]) > 20 && currentLine && !currentLine.endsWith(' ')) {
        currentLine += ' ';
      }
    } else {
      // T*
      flushLine();
    }
  }
  flushLine();
  return lines.join('\n');
}

export function extractTextFromPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new Error('Expected a Buffer for PDF parsing.');
  }
  const header = buffer.subarray(0, 8).toString('latin1');
  if (!header.startsWith('%PDF')) {
    throw new Error('Invalid PDF file.');
  }

  const rawLatin1 = buffer.toString('latin1');
  const streamMatches = [...rawLatin1.matchAll(/stream\r?\n([\s\S]*?)\r?\n?endstream/g)];
  const chunks = [];

  for (const match of streamMatches) {
    const rawStream = Buffer.from(match[1], 'latin1');
    let textStream = '';
    try {
      textStream = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      // Also handle uncompressed PDF streams or streams with trailing whitespace
      try {
        textStream = zlib.inflateSync(Buffer.from(match[1].trimEnd(), 'latin1')).toString('latin1');
      } catch {
        textStream = rawStream.toString('latin1');
      }
    }

    if (textStream.includes('Tj') || textStream.includes('TJ')) {
      const parsed = extractTextFromContentStream(textStream);
      if (parsed.trim()) {
        chunks.push(parsed);
      }
    }
  }

  const combined = chunks
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!combined) {
    throw new Error('Could not extract selectable text from this PDF (it may be a scanned image). Please paste your resume text instead.');
  }

  return combined;
}
