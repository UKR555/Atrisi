import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeResumeAgainstJD, buildActionQueue, generateFollowUpDraft } from './src/analyzer.js';
import { searchLiveJobs } from './src/jobSearch.js';
import { extractTextFromPdfBuffer } from './src/pdfParser.js';
import { generateCoachSuggestions } from './src/llmCoach.js';
import { WorkspaceStore } from './src/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try {
        return Promise.resolve(req.body.trim() ? JSON.parse(req.body) : {});
      } catch {
        return Promise.reject(new Error('Invalid JSON body'));
      }
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 6_000_000) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function serveStatic(reqPath, res) {
  const normalizedPath = reqPath === '/' ? '/index.html' : reqPath;
  const safePath = path.normalize(normalizedPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(fullPath);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': content.length
  });
  res.end(content);
}

export function createRequestHandler({ dataPath, fetchImpl = fetch } = {}) {
  const store = new WorkspaceStore(dataPath);

  return async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, service: 'nextstep-ai' });
        return;
      }

      if (pathname === '/api/jobs/search' && req.method === 'GET') {
        const data = store.read();
        const query = reqUrl.searchParams.get('q') || '';
        const internOnly = reqUrl.searchParams.get('internOnly') === 'true';
        const remoteOnly = reqUrl.searchParams.get('remoteOnly') === 'true';
        const limitParam = Number(reqUrl.searchParams.get('limit') || 15);
        const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 30) : 15;

        const results = await searchLiveJobs({
          query,
          internOnly,
          remoteOnly,
          resumeText: data.profile.resumeText,
          limit,
          fetchImpl
        });
        sendJson(res, 200, results);
        return;
      }

      if (pathname === '/api/workspace' && req.method === 'GET') {
        const data = store.read();
        const queue = buildActionQueue(data.applications);
        sendJson(res, 200, {
          profile: data.profile,
          applications: data.applications,
          actionQueue: queue
        });
        return;
      }

      if (pathname === '/api/resume' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const updated = store.updateResume(body);
        sendJson(res, 200, {
          profile: updated.profile,
          applications: updated.applications,
          actionQueue: buildActionQueue(updated.applications)
        });
        return;
      }

      if (pathname === '/api/resume/pdf' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.pdfBase64) {
          sendJson(res, 400, { error: 'Missing pdfBase64 payload' });
          return;
        }
        const pdfBuffer = Buffer.from(String(body.pdfBase64), 'base64');
        const extractedText = extractTextFromPdfBuffer(pdfBuffer);
        if (body.saveToProfile) {
          const updated = store.updateResume({
            candidateName: body.candidateName,
            targetRole: body.targetRole,
            resumeText: extractedText
          });
          sendJson(res, 200, {
            extractedText,
            profile: updated.profile,
            applications: updated.applications,
            actionQueue: buildActionQueue(updated.applications)
          });
          return;
        }
        sendJson(res, 200, { extractedText });
        return;
      }

      if (pathname === '/api/ai/coach' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const workspace = store.read();
        const result = await generateCoachSuggestions({
          mode: body.mode || 'bullets',
          resumeText: body.resumeText !== undefined ? body.resumeText : workspace.profile.resumeText,
          jdText: body.jdText || '',
          company: body.company || '',
          role: body.role || '',
          candidateName: workspace.profile.candidateName || 'Candidate',
          provider: body.provider || 'builtin',
          apiKey: body.apiKey || '',
          fetchImpl
        });
        sendJson(res, 200, result);
        return;
      }

      if (pathname === '/api/analyze' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const workspace = store.read();
        const resumeText = body.resumeText !== undefined ? body.resumeText : workspace.profile.resumeText;
        const analysis = analyzeResumeAgainstJD({
          resumeText,
          jdText: body.jdText || '',
          roleTitle: body.role || '',
          company: body.company || ''
        });
        sendJson(res, 200, { analysis });
        return;
      }

      if (pathname === '/api/applications' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const created = store.addApplication(body);
        const data = store.read();
        sendJson(res, 201, {
          application: created,
          actionQueue: buildActionQueue(data.applications)
        });
        return;
      }

      const appMatch = pathname.match(/^\/api\/applications\/([a-zA-Z0-9_-]+)$/);
      if (appMatch) {
        const id = appMatch[1];
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = store.updateApplication(id, body);
          if (!updated) {
            sendJson(res, 404, { error: 'Application not found' });
            return;
          }
          const data = store.read();
          sendJson(res, 200, {
            application: updated,
            actionQueue: buildActionQueue(data.applications)
          });
          return;
        }

        if (req.method === 'DELETE') {
          const deleted = store.deleteApplication(id);
          if (!deleted) {
            sendJson(res, 404, { error: 'Application not found' });
            return;
          }
          const data = store.read();
          sendJson(res, 200, {
            deleted: true,
            actionQueue: buildActionQueue(data.applications)
          });
          return;
        }
      }

      const followUpMatch = pathname.match(/^\/api\/applications\/([a-zA-Z0-9_-]+)\/followup$/);
      if (followUpMatch && req.method === 'GET') {
        const data = store.read();
        const app = data.applications.find((a) => a.id === followUpMatch[1]);
        if (!app) {
          sendJson(res, 404, { error: 'Application not found' });
          return;
        }
        const draft = generateFollowUpDraft(app, data.profile);
        sendJson(res, 200, { draft });
        return;
      }

      if (pathname === '/api/reset-demo' && req.method === 'POST') {
        const data = store.resetDemo();
        sendJson(res, 200, {
          profile: data.profile,
          applications: data.applications,
          actionQueue: buildActionQueue(data.applications)
        });
        return;
      }

      if (pathname === '/api/export.csv' && req.method === 'GET') {
        const data = store.read();
        const headers = [
          'Company',
          'Role',
          'Platform',
          'Status',
          'Match Score (%)',
          'Readiness',
          'Applied Date',
          'Deadline',
          'Followed Up',
          'Matched Skills',
          'Missing Skills',
          'URL',
          'Notes'
        ];
        const rows = data.applications.map((app) => [
          app.company,
          app.role,
          app.platform,
          app.status,
          app.analysis?.matchScore ?? '',
          app.analysis?.readiness ?? '',
          app.appliedDate || '',
          app.deadline || '',
          app.followedUp ? 'Yes' : 'No',
          (app.analysis?.matchedSkills || []).map((s) => s.name).join('; '),
          (app.analysis?.missingSkills || []).map((s) => s.name).join('; '),
          app.url || '',
          app.notes || ''
        ]);
        const csv = [headers, ...rows]
          .map((row) => row.map(escapeCsvCell).join(','))
          .join('\r\n');

        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="nextstep-applications.csv"'
        });
        res.end(csv);
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API route not found' });
        return;
      }

      serveStatic(pathname, res);
    } catch (err) {
      const status = err.message === 'Invalid JSON body' || err.message === 'Company and Role are required.' ? 400 : 500;
      sendJson(res, status, { error: err.message || 'Internal Server Error' });
    }
  };
}

export function createAppServer({ dataPath, fetchImpl = fetch } = {}) {
  return http.createServer(createRequestHandler({ dataPath, fetchImpl }));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const PORT = Number(process.env.PORT) || 3456;
  const server = createAppServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`NextStep AI running at http://127.0.0.1:${PORT}`);
  });
}
