import test from 'node:test';
import assert from 'node:assert/strict';
import { stripHtml, inferQueryFromResume, searchLiveJobs } from '../src/jobSearch.js';

test('stripHtml converts job description HTML into clean readable lines', () => {
  const html = '<p>Build <strong>React</strong> &amp; Node.js apps.</p><ul><li>Write TypeScript</li><li>Use Git</li></ul>';
  const clean = stripHtml(html);
  assert.match(clean, /Build React & Node\.js apps\./);
  assert.match(clean, /- Write TypeScript/);
  assert.ok(!clean.includes('<p>'));
});

test('inferQueryFromResume extracts top skills for auto-matching', () => {
  const query = inferQueryFromResume('Skills: React, TypeScript, Node.js, PostgreSQL');
  assert.ok(query.length > 0);
  assert.match(query.toLowerCase(), /javascript|typescript|react|node/);
});

test('searchLiveJobs aggregates providers, handles partial failure, and ranks by resume match', async () => {
  const mockFetch = async (url) => {
    if (url.includes('remotive.com')) {
      return {
        ok: true,
        json: async () => ({
          jobs: [
            {
              id: 101,
              title: 'Frontend React Intern',
              company_name: 'BrightUI',
              candidate_required_location: 'Remote',
              url: 'https://example.com/101',
              publication_date: '2026-12-09',
              tags: ['React', 'TypeScript'],
              description: '<p>Need React, TypeScript, JavaScript, and Git.</p>'
            }
          ]
        })
      };
    }
    if (url.includes('arbeitnow.com')) {
      return {
        ok: true,
        json: async () => ({
          data: [
            {
              slug: 'backend-rust-202',
              title: 'Rust Systems Engineer',
              company_name: 'SystemsCo',
              location: 'Berlin',
              remote: false,
              url: 'https://example.com/202',
              created_at: 1765200000,
              tags: ['Rust', 'Kubernetes'],
              description: '<p>Need Rust, Kubernetes, Docker, and React exposure.</p>'
            }
          ]
        })
      };
    }
    // Simulate third provider failing gracefully
    throw new Error('Provider timeout');
  };

  const result = await searchLiveJobs({
    query: 'react',
    resumeText: 'Skills: React, TypeScript, JavaScript, Git',
    fetchImpl: mockFetch
  });

  assert.deepEqual(result.activeSources, ['Remotive', 'Arbeitnow']);
  assert.equal(result.sourceErrors.length, 1);
  assert.equal(result.jobs.length, 2);
  // BrightUI matches React, TypeScript, JavaScript, Git -> should rank #1
  assert.equal(result.jobs[0].company, 'BrightUI');
  assert.ok(result.jobs[0].analysis.matchScore > result.jobs[1].analysis.matchScore);
});
