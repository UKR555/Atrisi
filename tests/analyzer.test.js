import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCatalogSkills,
  analyzeResumeAgainstJD,
  buildActionQueue,
  generateFollowUpDraft
} from '../src/analyzer.js';

test('extractCatalogSkills handles aliases and special symbols like C++ and Node.js', () => {
  const skills = extractCatalogSkills('Proficient in JS, React.js, Node.js, C++, and Postgres.');
  const names = skills.map((s) => s.name);

  assert.ok(names.includes('JavaScript'));
  assert.ok(names.includes('React'));
  assert.ok(names.includes('Node.js'));
  assert.ok(names.includes('C++'));
  assert.ok(names.includes('PostgreSQL'));
});

test('analyzeResumeAgainstJD computes match score, missing skills, and next steps', () => {
  const resumeText = 'Skills: JavaScript, React, Git, HTML, CSS, REST APIs.';
  const jdText = `Frontend Intern (Remote)
  Requirements:
  - Experience with JavaScript, React, TypeScript, and Docker
  - Knowledge of REST APIs and Testing`;

  const result = analyzeResumeAgainstJD({
    resumeText,
    jdText,
    roleTitle: 'Frontend Intern',
    company: 'Acme'
  });

  assert.ok(result.matchScore > 0 && result.matchScore < 100);
  assert.equal(result.summary.workMode, 'Remote');

  const matchedNames = result.matchedSkills.map((s) => s.name);
  const missingNames = result.missingSkills.map((s) => s.name);

  assert.ok(matchedNames.includes('JavaScript'));
  assert.ok(matchedNames.includes('React'));
  assert.ok(missingNames.includes('TypeScript'));
  assert.ok(missingNames.includes('Docker'));
  assert.ok(result.bulletSuggestions.some((b) => b.skill === 'TypeScript'));
  assert.ok(result.nextSteps.length >= 2);
});

test('buildActionQueue prioritizes urgent deadlines and overdue follow-ups', () => {
  const refDate = new Date('2026-12-10T10:00:00Z');
  const apps = [
    {
      id: '1',
      company: 'BetaCorp',
      role: 'SWE Intern',
      status: 'Applied',
      appliedDate: '2026-12-01',
      followedUp: false,
      analysis: { matchScore: 80, matchedSkills: [{ name: 'React' }], missingSkills: [] }
    },
    {
      id: '2',
      company: 'AlphaCorp',
      role: 'AI Intern',
      status: 'Saved',
      deadline: '2026-12-11',
      followedUp: false,
      analysis: { matchScore: 55, matchedSkills: [], missingSkills: [{ name: 'Python' }] }
    }
  ];

  const queue = buildActionQueue(apps, refDate);
  assert.equal(queue.length, 2);
  assert.equal(queue[0].company, 'AlphaCorp');
  assert.equal(queue[0].type, 'deadline');
  assert.equal(queue[1].company, 'BetaCorp');
  assert.equal(queue[1].type, 'follow_up');
});

test('generateFollowUpDraft includes company, role, candidate name, and matched skills', () => {
  const draft = generateFollowUpDraft(
    {
      company: 'Stripe',
      role: 'Frontend Intern',
      status: 'Applied',
      analysis: { matchedSkills: [{ name: 'React' }, { name: 'TypeScript' }] }
    },
    { candidateName: 'Uday Kumar' }
  );

  assert.match(draft.subject, /Frontend Intern/);
  assert.match(draft.subject, /Uday Kumar/);
  assert.match(draft.body, /Stripe/);
  assert.match(draft.body, /React, TypeScript/);
});
