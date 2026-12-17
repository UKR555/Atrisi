import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { analyzeResumeAgainstJD } from './analyzer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
  process.env.VERCEL_ENV ||
  process.env.NOW_REGION ||
  process.env.AWS_LAMBDA_FUNCTION_NAME
);
const TMP_DATA_PATH = path.join(os.tmpdir(), 'nextstep-workspace.json');
const DEFAULT_DATA_PATH = IS_SERVERLESS
  ? TMP_DATA_PATH
  : path.resolve(__dirname, '..', 'data', 'workspace.json');

function isoDaysOffset(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function createDemoSeed() {
  const resumeText = `Uday Kumar — B.Tech Computer Science Student (2027)
Skills: JavaScript, TypeScript, Python, React, Node.js, Express, HTML/CSS, SQL, MongoDB, Git, REST APIs, Problem Solving, DSA
Projects:
- Campus Events Portal: Built a React + Node.js web app with MongoDB persistence, REST APIs, and responsive UI for 400+ students.
- Smart Study Planner: Created a Python + SQL scheduling helper that automates weekly study reminders and tracks task completion.
Education: GITAM University — B.Tech CSE (CGPA 8.7/10)`;

  const sampleApps = [
    {
      id: 'app-razorpay-fe',
      company: 'Razorpay',
      role: 'Frontend Engineering Intern',
      platform: 'LinkedIn',
      url: 'https://razorpay.com/jobs',
      status: 'Applied',
      appliedDate: isoDaysOffset(-9),
      deadline: isoDaysOffset(5),
      followedUp: false,
      notes: 'Applied with v2 resume. Need to send a recruiter follow-up.',
      jdText: `We are looking for a Frontend Engineering Intern to build fast, accessible web interfaces.
Requirements:
- Strong foundation in JavaScript, TypeScript, React, HTML/CSS
- Experience integrating REST APIs and state management (Redux)
- Familiarity with Responsive Design, Accessibility, and Git
- Bonus: Unit testing with Jest or Playwright`
    },
    {
      id: 'app-atlassian-swe',
      company: 'Atlassian',
      role: 'Software Engineer Intern (Full Stack)',
      platform: 'Company Portal',
      url: 'https://www.atlassian.com/company/careers',
      status: 'Saved',
      appliedDate: '',
      deadline: isoDaysOffset(2),
      followedUp: false,
      notes: 'Deadline is coming up soon — tailor resume first.',
      jdText: `Join our engineering team as a Full Stack Software Engineer Intern.
Requirements:
- Proficiency in JavaScript, TypeScript, React, and Node.js
- Experience with PostgreSQL, Docker, and CI/CD pipelines
- Understanding of Data Structures, Algorithms, REST APIs, and Testing
- Strong communication and collaborative problem-solving skills`
    },
    {
      id: 'app-swiggy-ai',
      company: 'Swiggy',
      role: 'AI / Python Developer Intern',
      platform: 'College Placement Cell',
      url: 'https://careers.swiggy.com',
      status: 'Interview',
      appliedDate: isoDaysOffset(-6),
      deadline: '',
      followedUp: true,
      notes: 'Technical round scheduled this week. Focus on Python + API design.',
      jdText: `Seeking an AI & Backend Intern to prototype intelligent workflow assistants.
Responsibilities & Skills:
- Strong Python, FastAPI or Node.js, and SQL experience
- Hands-on exposure to NLP, LLM / Generative AI workflows, and Pandas
- Ability to build clean REST APIs and collaborate in Agile sprints`
    },
    {
      id: 'app-zoho-qa',
      company: 'Zoho',
      role: 'Product Engineer Intern',
      platform: 'Naukri / Campus',
      url: 'https://www.zoho.com/careers',
      status: 'Assessment',
      appliedDate: isoDaysOffset(-4),
      deadline: isoDaysOffset(3),
      followedUp: false,
      notes: 'Online coding assessment invite received.',
      jdText: `Product Engineer Intern focused on scalable web applications.
Qualifications:
- Solid DSA, Java or Python, JavaScript, and SQL
- Understanding of REST APIs, Git, and debugging`
    }
  ];

  const applications = sampleApps.map((item) => ({
    ...item,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    analysis: analyzeResumeAgainstJD({
      resumeText,
      jdText: item.jdText,
      roleTitle: item.role,
      company: item.company
    })
  }));

  return {
    profile: {
      candidateName: 'Uday Kumar',
      targetRole: 'Software / AI Engineering Intern',
      resumeText,
      updatedAt: new Date().toISOString()
    },
    applications
  };
}

export class WorkspaceStore {
  constructor(filePath = DEFAULT_DATA_PATH) {
    this.filePath = filePath;
    this.memoryFallback = null;
  }

  ensureInitialized() {
    if (this.memoryFallback) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (!fs.existsSync(this.filePath)) {
        this.write(createDemoSeed());
      }
    } catch {
      // Fallback to /tmp if the primary directory is read-only (e.g. serverless environment)
      if (this.filePath !== TMP_DATA_PATH) {
        this.filePath = TMP_DATA_PATH;
        try {
          if (!fs.existsSync(this.filePath)) {
            fs.writeFileSync(this.filePath, JSON.stringify(createDemoSeed(), null, 2), 'utf8');
          }
          return;
        } catch {
          // Fall through to in-memory seed
        }
      }
      this.memoryFallback = createDemoSeed();
    }
  }

  read() {
    this.ensureInitialized();
    if (this.memoryFallback) {
      return structuredClone(this.memoryFallback);
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw);
    } catch {
      const seed = createDemoSeed();
      this.memoryFallback = seed;
      return structuredClone(seed);
    }
  }

  write(data) {
    if (this.memoryFallback) {
      this.memoryFallback = structuredClone(data);
      return data;
    }
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
      return data;
    } catch {
      if (this.filePath !== TMP_DATA_PATH) {
        this.filePath = TMP_DATA_PATH;
        try {
          fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
          return data;
        } catch {
          // Fall through to in-memory
        }
      }
      this.memoryFallback = structuredClone(data);
      return data;
    }
  }

  updateResume({ candidateName, targetRole, resumeText }) {
    const data = this.read();
    data.profile = {
      candidateName: candidateName !== undefined ? String(candidateName).trim() : data.profile.candidateName,
      targetRole: targetRole !== undefined ? String(targetRole).trim() : data.profile.targetRole,
      resumeText: resumeText !== undefined ? String(resumeText) : data.profile.resumeText,
      updatedAt: new Date().toISOString()
    };

    data.applications = data.applications.map((app) => ({
      ...app,
      updatedAt: new Date().toISOString(),
      analysis: analyzeResumeAgainstJD({
        resumeText: data.profile.resumeText,
        jdText: app.jdText,
        roleTitle: app.role,
        company: app.company
      })
    }));

    return this.write(data);
  }

  addApplication(payload) {
    const data = this.read();
    const resumeText = payload.resumeText ?? data.profile.resumeText;
    const company = String(payload.company || '').trim();
    const role = String(payload.role || '').trim();
    const jdText = String(payload.jdText || '').trim();

    if (!company || !role) {
      throw new Error('Company and Role are required.');
    }

    const analysis = analyzeResumeAgainstJD({
      resumeText,
      jdText,
      roleTitle: role,
      company
    });

    const newApp = {
      id: `app-${crypto.randomUUID().slice(0, 8)}`,
      company,
      role,
      platform: String(payload.platform || 'LinkedIn').trim(),
      url: String(payload.url || '').trim(),
      status: String(payload.status || 'Saved').trim(),
      appliedDate: payload.appliedDate ? String(payload.appliedDate) : (payload.status === 'Applied' ? isoDaysOffset(0) : ''),
      deadline: payload.deadline ? String(payload.deadline) : '',
      followedUp: Boolean(payload.followedUp),
      notes: String(payload.notes || '').trim(),
      jdText,
      analysis,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    data.applications.unshift(newApp);
    this.write(data);
    return newApp;
  }

  updateApplication(id, updates) {
    const data = this.read();
    const idx = data.applications.findIndex((a) => a.id === id);
    if (idx === -1) return null;

    const existing = data.applications[idx];
    const next = {
      ...existing,
      ...updates,
      id: existing.id,
      updatedAt: new Date().toISOString()
    };

    if (updates.status === 'Applied' && !next.appliedDate) {
      next.appliedDate = isoDaysOffset(0);
    }

    if (updates.jdText !== undefined || updates.role !== undefined || updates.company !== undefined) {
      next.analysis = analyzeResumeAgainstJD({
        resumeText: data.profile.resumeText,
        jdText: next.jdText,
        roleTitle: next.role,
        company: next.company
      });
    }

    data.applications[idx] = next;
    this.write(data);
    return next;
  }

  deleteApplication(id) {
    const data = this.read();
    const before = data.applications.length;
    data.applications = data.applications.filter((a) => a.id !== id);
    if (data.applications.length === before) return false;
    this.write(data);
    return true;
  }

  resetDemo() {
    return this.write(createDemoSeed());
  }
}
