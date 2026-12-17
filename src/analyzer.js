import { SKILL_CATEGORIES, STOPWORDS } from './skillsCatalog.js';

const CATEGORY_LABELS = {
  languages: 'Languages',
  frontend: 'Frontend',
  backend: 'Backend & APIs',
  data_ai: 'Data & AI',
  cloud_devops: 'Cloud & DevOps',
  product_soft: 'Product & Core'
};

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAliasRegex(alias) {
  const escaped = escapeRegex(alias.toLowerCase());
  // Use custom token boundaries so symbols like c++, c#, .net, node.js match reliably
  return new RegExp(`(^|[^a-z0-9_+#.])${escaped}($|[^a-z0-9_+#])`, 'i');
}

const ALL_SKILLS = Object.entries(SKILL_CATEGORIES).flatMap(([category, skills]) =>
  skills.map((skill) => ({
    ...skill,
    category,
    categoryLabel: CATEGORY_LABELS[category] || category,
    matchers: skill.aliases.map((alias) => ({
      alias,
      regex: buildAliasRegex(alias)
    }))
  }))
);

export function extractCatalogSkills(text = '') {
  const normalized = String(text || '');
  if (!normalized.trim()) return [];

  const found = [];
  for (const skill of ALL_SKILLS) {
    let hitCount = 0;
    for (const { alias, regex } of skill.matchers) {
      const globalRegex = new RegExp(regex.source, 'gi');
      const matches = normalized.match(globalRegex);
      if (matches && matches.length > 0) {
        hitCount += matches.length;
      }
      // Also catch exact simple words at start/end when alias has dots like node.js
      if (hitCount === 0 && alias.includes('.') && normalized.toLowerCase().includes(alias.toLowerCase())) {
        hitCount += 1;
      }
    }
    if (hitCount > 0) {
      found.push({
        name: skill.name,
        category: skill.category,
        categoryLabel: skill.categoryLabel,
        mentions: hitCount
      });
    }
  }

  return found.sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name));
}

export function extractDomainKeywords(text = '', limit = 12) {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-\s]/g, ' ');
  const words = cleaned.split(/\s+/).filter(Boolean);
  const counts = new Map();

  for (const word of words) {
    const token = word.replace(/^[.-]+|[.-]+$/g, '');
    if (token.length < 3 || STOPWORDS.has(token) || /^\d+$/.test(token)) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term]) => term);
}

export function summarizeJobDescription(jdText = '', jdSkills = []) {
  const text = String(jdText || '').trim();
  if (!text) {
    return {
      workMode: 'Not specified',
      topSkills: [],
      highlights: []
    };
  }

  const lower = text.toLowerCase();
  let workMode = 'Not specified';
  if (/\bremote\b/.test(lower)) workMode = 'Remote';
  else if (/\bhybrid\b/.test(lower)) workMode = 'Hybrid';
  else if (/\bon-?site\b|\bin-?office\b/.test(lower)) workMode = 'On-site';

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-•*]+/, '').trim())
    .filter((line) => line.length >= 18 && line.length <= 180);

  const requirementLines = lines.filter((line) =>
    /(experience|proficien|knowledge|build|design|collaborate|familiar|understand|create|implement|analy[sz]e|develop|maintain)/i.test(line)
  );

  const highlights = (requirementLines.length > 0 ? requirementLines : lines).slice(0, 4);

  return {
    workMode,
    topSkills: jdSkills.slice(0, 6).map((s) => s.name),
    highlights
  };
}

function buildBulletSuggestion(skillName, roleTitle = 'this role') {
  const templates = {
    Docker: `Containerized full-stack services using Docker to standardize local setup and simplify deployment for ${roleTitle} workflows.`,
    'CI/CD': `Automated build, lint, and test checks with GitHub Actions CI/CD pipelines, catching regressions before merge.`,
    TypeScript: `Migrated core application modules to TypeScript with strict interfaces, reducing runtime bugs and improving maintainability.`,
    React: `Built reusable, accessible React components and state-driven views to streamline user workflows.`,
    'Node.js': `Developed RESTful backend endpoints in Node.js with input validation, structured error handling, and JSON persistence.`,
    PostgreSQL: `Designed normalized PostgreSQL schemas and indexed queries to support fast filtering and reliable data storage.`,
    Python: `Built Python data-processing and automation scripts to clean inputs, compute metrics, and generate structured outputs.`,
    Testing: `Added automated unit and integration tests covering edge cases and API contracts to improve release confidence.`,
    AWS: `Deployed and configured cloud resources on AWS (S3/EC2) with environment-based configuration and logging.`,
    Git: `Collaborated using Git feature branches, clean commit history, and pull request reviews.`
  };

  if (templates[skillName]) return templates[skillName];
  return `Applied ${skillName} in a hands-on project to deliver measurable improvements relevant to ${roleTitle} responsibilities.`;
}

function buildInterviewTopics(jdSkills, roleTitle) {
  const topNames = jdSkills.slice(0, 4).map((s) => s.name);
  if (topNames.length === 0) {
    return [
      `Prepare a 60-second walkthrough of one project relevant to ${roleTitle || 'the role'}.`,
      'Review core problem-solving tradeoffs and how you debugged a tricky issue.'
    ];
  }
  return [
    `Review core concepts and real project examples using ${topNames.slice(0, 3).join(', ')}.`,
    `Be ready to explain one end-to-end project architecture, including challenges and measurable impact.`
  ];
}

export function analyzeResumeAgainstJD({ resumeText = '', jdText = '', roleTitle = '', company = '' }) {
  const cleanResume = String(resumeText || '').trim();
  const cleanJD = String(jdText || '').trim();

  const resumeSkills = extractCatalogSkills(cleanResume);
  const jdSkills = extractCatalogSkills(cleanJD);

  const resumeSkillMap = new Map(resumeSkills.map((s) => [s.name, s]));
  const jdSkillMap = new Map(jdSkills.map((s) => [s.name, s]));

  const matchedSkills = [];
  const missingSkills = [];

  for (const skill of jdSkills) {
    if (resumeSkillMap.has(skill.name)) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const extraStrengths = resumeSkills
    .filter((s) => !jdSkillMap.has(s.name))
    .slice(0, 6);

  // Fallback keyword overlap when JD uses non-catalog domain terms
  const jdKeywords = extractDomainKeywords(cleanJD, 14);
  const resumeLower = cleanResume.toLowerCase();
  const matchedDomainKeywords = jdKeywords.filter((kw) => resumeLower.includes(kw));
  const missingDomainKeywords = jdKeywords
    .filter((kw) => !resumeLower.includes(kw))
    .filter((kw) => !missingSkills.some((s) => s.name.toLowerCase().includes(kw)))
    .slice(0, 6);

  let matchScore = 0;
  if (!cleanResume || !cleanJD) {
    matchScore = 0;
  } else if (jdSkills.length > 0) {
    // Weighted score: 80% catalog skill alignment + 20% broader domain term alignment
    const totalWeight = jdSkills.reduce((acc, s) => acc + Math.min(s.mentions, 3), 0);
    const matchedWeight = matchedSkills.reduce((acc, s) => acc + Math.min(s.mentions, 3), 0);
    const skillRatio = totalWeight > 0 ? matchedWeight / totalWeight : 0;
    const kwRatio = jdKeywords.length > 0 ? matchedDomainKeywords.length / jdKeywords.length : skillRatio;
    matchScore = Math.round((skillRatio * 0.8 + kwRatio * 0.2) * 100);
  } else if (jdKeywords.length > 0) {
    matchScore = Math.round((matchedDomainKeywords.length / jdKeywords.length) * 100);
  }

  matchScore = Math.max(0, Math.min(100, matchScore));

  let readiness = 'Needs Major Tailoring';
  let readinessTone = 'danger';
  if (matchScore >= 75) {
    readiness = 'Ready to Apply';
    readinessTone = 'success';
  } else if (matchScore >= 50) {
    readiness = 'Quick Tailor Recommended';
    readinessTone = 'warning';
  }

  const summary = summarizeJobDescription(cleanJD, jdSkills);
  const topMissing = missingSkills.slice(0, 4).map((s) => s.name);
  const bulletSuggestions = topMissing.map((skill) => ({
    skill,
    suggestion: buildBulletSuggestion(skill, roleTitle || 'this role')
  }));

  const nextSteps = [];
  if (!cleanResume) {
    nextSteps.push({
      priority: 'high',
      title: 'Add your resume text first',
      detail: 'Paste or upload your resume so NextStep can compute your exact skill match.'
    });
  } else if (!cleanJD) {
    nextSteps.push({
      priority: 'high',
      title: 'Paste a job description',
      detail: 'Add the target job description to extract required skills and tailored actions.'
    });
  } else {
    if (topMissing.length > 0) {
      nextSteps.push({
        priority: matchScore < 60 ? 'high' : 'medium',
        title: `Highlight ${topMissing.slice(0, 3).join(', ')} on your resume`,
        detail: `These skills appear in the ${company || 'target'} posting but were not detected in your resume. Only add skills you have actually practiced or built a quick project with.`
      });
    } else {
      nextSteps.push({
        priority: 'medium',
        title: 'Strong keyword match — prioritize submitting early',
        detail: `Your resume already covers ${matchedSkills.length} key skills from this posting. Put your closest matching project near the top.`
      });
    }

    if (missingDomainKeywords.length > 0) {
      nextSteps.push({
        priority: 'low',
        title: `Mirror role terminology: ${missingDomainKeywords.slice(0, 3).join(', ')}`,
        detail: 'Using the exact phrasing from the job description helps both ATS filters and human recruiters scan faster.'
      });
    }

    nextSteps.push({
      priority: 'medium',
      title: 'Save to tracker & set a 7-day follow-up target',
      detail: 'Track the application status and follow up if you do not hear back within 7 days.'
    });
  }

  return {
    matchScore,
    readiness,
    readinessTone,
    matchedSkills,
    missingSkills,
    extraStrengths,
    missingDomainKeywords,
    summary,
    bulletSuggestions,
    interviewTopics: buildInterviewTopics(jdSkills, roleTitle),
    nextSteps
  };
}

export function daysSince(isoDate, referenceDate = new Date()) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffMs = referenceDate.getTime() - parsed.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function daysUntil(isoDate, referenceDate = new Date()) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const startOfRef = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const startOfTarget = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  return Math.round((startOfTarget.getTime() - startOfRef.getTime()) / (1000 * 60 * 60 * 24));
}

export function generateFollowUpDraft(app, resumeProfile = {}) {
  const candidateName = resumeProfile.candidateName || 'Candidate';
  const strengths = (app.analysis?.matchedSkills || []).slice(0, 3).map((s) => s.name);
  const strengthPhrase = strengths.length > 0
    ? `especially my hands-on experience with ${strengths.join(', ')}`
    : 'my background building practical software projects';

  const status = app.status || 'Applied';
  if (status === 'Interview' || status === 'Offer') {
    return {
      subject: `Thank you – ${app.role} at ${app.company}`,
      body: `Hi ${app.company} Hiring Team,\n\nThank you for speaking with me about the ${app.role} position. I really enjoyed learning more about the team and how ${strengthPhrase} aligns with the role.\n\nPlease let me know if there is any additional information I can share as you finalize next steps.\n\nBest regards,\n${candidateName}`
    };
  }

  return {
    subject: `Following up: ${app.role} application – ${candidateName}`,
    body: `Hi ${app.company} Hiring Team,\n\nI recently applied for the ${app.role} role and wanted to express my continued enthusiasm for the opportunity. Given ${strengthPhrase}, I would be excited to contribute to your team.\n\nThank you for your time and consideration—I'd welcome the chance to connect.\n\nBest regards,\n${candidateName}`
  };
}

export function buildActionQueue(applications = [], referenceDate = new Date()) {
  const queue = [];

  for (const app of applications) {
    if (app.status === 'Rejected' || app.status === 'Offer') continue;

    const dlDays = daysUntil(app.deadline, referenceDate);
    const appliedDays = daysSince(app.appliedDate, referenceDate);
    const score = app.analysis?.matchScore ?? null;
    const missingTop = (app.analysis?.missingSkills || []).slice(0, 3).map((s) => s.name);

    // 1. Urgent deadline for Saved applications
    if (app.status === 'Saved' && dlDays !== null && dlDays >= 0 && dlDays <= 3) {
      queue.push({
        id: `deadline-${app.id}`,
        applicationId: app.id,
        company: app.company,
        role: app.role,
        urgency: 'urgent',
        urgencyRank: 1,
        type: 'deadline',
        actionLabel: dlDays === 0 ? 'Deadline today — submit now' : `Deadline in ${dlDays} day${dlDays === 1 ? '' : 's'}`,
        recommendation: missingTop.length > 0
          ? `Tailor your resume with ${missingTop.join(', ')} and submit before ${app.deadline}.`
          : `Your match score is ${score ?? 'ready'}%. Submit your application before ${app.deadline}.`,
        ctaType: 'inspect'
      });
      continue;
    }

    // 2. Follow-up due for Applied applications (>= 7 days)
    if (app.status === 'Applied' && appliedDays !== null && appliedDays >= 7 && !app.followedUp) {
      queue.push({
        id: `followup-${app.id}`,
        applicationId: app.id,
        company: app.company,
        role: app.role,
        urgency: 'high',
        urgencyRank: 2,
        type: 'follow_up',
        actionLabel: `Follow up (${appliedDays} days since applying)`,
        recommendation: `Send a short follow-up message to ${app.company} highlighting your top matched skills.`,
        ctaType: 'draft_followup'
      });
    }

    // 3. Saved applications needing tailoring before applying
    if (app.status === 'Saved') {
      queue.push({
        id: `tailor-${app.id}`,
        applicationId: app.id,
        company: app.company,
        role: app.role,
        urgency: score !== null && score < 60 ? 'medium' : 'normal',
        urgencyRank: score !== null && score < 60 ? 3 : 4,
        type: 'tailor',
        actionLabel: score !== null && score < 65
          ? `Tailor resume (${score}% match)`
          : `Ready to apply (${score ?? 0}% match)`,
        recommendation: missingTop.length > 0
          ? `Add missing skills (${missingTop.join(', ')}) to boost your match before submitting.`
          : `Strong alignment! Move ${app.company} from Saved to Applied once submitted.`,
        ctaType: 'inspect'
      });
    }

    // 4. Assessment or Interview prep
    if (app.status === 'Assessment' || app.status === 'Interview') {
      const topics = app.analysis?.interviewTopics || [];
      queue.push({
        id: `prep-${app.id}`,
        applicationId: app.id,
        company: app.company,
        role: app.role,
        urgency: 'high',
        urgencyRank: 2,
        type: 'prep',
        actionLabel: `${app.status} prep for ${app.company}`,
        recommendation: topics[0] || `Review core requirements for ${app.role} and prepare concise project stories.`,
        ctaType: 'inspect'
      });
    }
  }

  return queue.sort((a, b) => a.urgencyRank - b.urgencyRank || a.company.localeCompare(b.company));
}
