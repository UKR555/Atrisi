import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../src/appHandler.js';

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nextstep-test-'));
  const dataPath = path.join(tmpDir, 'workspace.json');
  const mockFetch = async (url) => {
    if (url.includes('remotive.com')) {
      return {
        ok: true,
        json: async () => ({
          jobs: [
            {
              id: 55,
              title: 'Software Intern',
              company_name: 'DemoCloud',
              candidate_required_location: 'Remote',
              url: 'https://example.com/55',
              publication_date: '2026-12-10',
              tags: ['React', 'Node.js'],
              description: '<p>Build web apps with React, Node.js, and Git.</p>'
            }
          ]
        })
      };
    }
    return { ok: true, json: async () => ({ data: [], jobs: [] }) };
  };
  const server = createAppServer({ dataPath, fetchImpl: mockFetch });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    cleanup: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('API lifecycle: health, workspace seed, analyze, create, update, export CSV, delete', async () => {
  const { baseUrl, cleanup } = await startTestServer();

  try {
    // 1. Health
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    // 2. Initial workspace has seeded demo apps & action queue
    const wsRes = await fetch(`${baseUrl}/api/workspace`);
    assert.equal(wsRes.status, 200);
    const ws = await wsRes.json();
    assert.ok(ws.applications.length >= 4);
    assert.ok(ws.actionQueue.length >= 1);

    // 3. Analyze JD
    const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Vercel',
        role: 'Frontend Intern',
        jdText: 'Need React, TypeScript, Next.js, and Git.'
      })
    });
    assert.equal(analyzeRes.status, 200);
    const analyzed = await analyzeRes.json();
    assert.ok(typeof analyzed.analysis.matchScore === 'number');

    // 4. Create new application
    const createRes = await fetch(`${baseUrl}/api/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Vercel',
        role: 'Frontend Intern',
        platform: 'Company Portal',
        status: 'Saved',
        jdText: 'Need React, TypeScript, Next.js, and Git.'
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.application.company, 'Vercel');

    // 5. Update status to Applied
    const patchRes = await fetch(`${baseUrl}/api/applications/${created.application.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Applied' })
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.application.status, 'Applied');
    assert.ok(patched.application.appliedDate);

    // 6. Export CSV
    const csvRes = await fetch(`${baseUrl}/api/export.csv`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.match(csvText, /Company,Role,Platform,Status/);
    assert.match(csvText, /Vercel/);

    // 7. Live job search endpoint
    const liveRes = await fetch(`${baseUrl}/api/jobs/search?q=react`);
    assert.equal(liveRes.status, 200);
    const liveData = await liveRes.json();
    assert.equal(liveData.jobs.length, 1);
    assert.equal(liveData.jobs[0].company, 'DemoCloud');
    assert.ok(typeof liveData.jobs[0].analysis.matchScore === 'number');

    // 8. AI Coach built-in mode
    const coachRes = await fetch(`${baseUrl}/api/ai/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'bullets',
        company: 'Vercel',
        role: 'Frontend Intern',
        jdText: 'Need React, TypeScript, Next.js, and Docker.'
      })
    });
    assert.equal(coachRes.status, 200);
    const coachData = await coachRes.json();
    assert.equal(coachData.engine, 'Built-in Smart Engine');
    assert.ok(coachData.content.length > 10);

    // 9. Delete application
    const delRes = await fetch(`${baseUrl}/api/applications/${created.application.id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 200);
  } finally {
    await cleanup();
  }
});

test('Vercel serverless entry point exports a valid request handler and serves /api/health', async () => {
  const { default: handler } = await import('../api/index.js');
  assert.equal(typeof handler, 'function');

  let statusCode = 0;
  let body = '';
  const mockRes = {
    writeHead(code) { statusCode = code; },
    setHeader() {},
    end(chunk) { body = String(chunk || ''); }
  };
  await handler({ url: '/api/health', method: 'GET', headers: { host: 'atrisi.vercel.app' } }, mockRes);
  assert.equal(statusCode, 200);
  assert.match(body, /"ok":true/);

  // Also simulate Vercel rewrite destination /api/index.js?__apiPath=workspace
  let wsStatus = 0;
  let wsBody = '';
  const mockRes2 = {
    writeHead(code) { wsStatus = code; },
    setHeader() {},
    end(chunk) { wsBody = String(chunk || ''); }
  };
  await handler({ url: '/api/index.js?__apiPath=workspace', method: 'GET', headers: { host: 'atrisi.vercel.app' } }, mockRes2);
  assert.equal(wsStatus, 200);
  assert.match(wsBody, /"applications":/);
});
