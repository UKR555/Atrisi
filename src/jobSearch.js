import { analyzeResumeAgainstJD, extractCatalogSkills } from './analyzer.js';

export function stripHtml(html = '') {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function inferQueryFromResume(resumeText = '') {
  const skills = extractCatalogSkills(resumeText);
  if (skills.length === 0) return 'software';
  return skills
    .slice(0, 2)
    .map((s) => s.name.split('/')[0].trim())
    .join(' ');
}

function normalizeJob(raw) {
  const cleanDesc = stripHtml(raw.descriptionHtml || '');
  return {
    externalId: String(raw.externalId || raw.url || `${raw.source}-${raw.company}-${raw.title}`),
    source: raw.source,
    company: String(raw.company || 'Unknown Company').trim(),
    title: String(raw.title || 'Untitled Role').trim(),
    location: String(raw.location || (raw.remote ? 'Remote' : 'Not specified')).trim(),
    remote: Boolean(raw.remote),
    url: String(raw.url || '').trim(),
    publishedAt: raw.publishedAt ? String(raw.publishedAt).slice(0, 10) : '',
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 6) : [],
    jdText: cleanDesc
  };
}

async function fetchRemotive(query, fetchImpl) {
  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=18`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((job) =>
    normalizeJob({
      externalId: `remotive-${job.id}`,
      source: 'Remotive',
      company: job.company_name,
      title: job.title,
      location: job.candidate_required_location || 'Remote',
      remote: true,
      url: job.url,
      publishedAt: job.publication_date,
      tags: job.tags || [],
      descriptionHtml: job.description || ''
    })
  );
}

async function fetchArbeitnow(fetchImpl) {
  const url = 'https://www.arbeitnow.com/api/job-board-api';
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Arbeitnow HTTP ${res.status}`);
  const data = await res.json();
  return (data.data || []).slice(0, 80).map((job) =>
    normalizeJob({
      externalId: `arbeitnow-${job.slug || job.url}`,
      source: 'Arbeitnow',
      company: job.company_name,
      title: job.title,
      location: job.location || (job.remote ? 'Remote' : 'Europe / Remote'),
      remote: Boolean(job.remote),
      url: job.url,
      publishedAt: job.created_at ? new Date(job.created_at * 1000).toISOString() : '',
      tags: job.tags || [],
      descriptionHtml: job.description || ''
    })
  );
}

async function fetchHimalayas(fetchImpl) {
  const url = 'https://himalayas.app/jobs/api?limit=30';
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Himalayas HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((job) =>
    normalizeJob({
      externalId: `himalayas-${job.guid || job.applicationLink}`,
      source: 'Himalayas',
      company: job.companyName,
      title: job.title,
      location: Array.isArray(job.locationRestrictions) && job.locationRestrictions.length > 0
        ? job.locationRestrictions.join(', ')
        : 'Remote',
      remote: true,
      url: job.applicationLink || job.guid,
      publishedAt: job.pubDate ? new Date(job.pubDate * 1000).toISOString() : '',
      tags: job.categories || [],
      descriptionHtml: job.description || job.excerpt || ''
    })
  );
}

function matchesQueryScore(job, terms) {
  if (terms.length === 0) return 1;
  const haystack = `${job.title} ${job.company} ${job.tags.join(' ')} ${job.jdText.slice(0, 1200)}`.toLowerCase();
  let hits = 0;
  for (const term of terms) {
    if (haystack.includes(term)) hits += 1;
  }
  return hits;
}

export async function searchLiveJobs({
  query = '',
  internOnly = false,
  remoteOnly = false,
  resumeText = '',
  limit = 15,
  fetchImpl = fetch
} = {}) {
  const effectiveQuery = String(query || '').trim() || inferQueryFromResume(resumeText);
  const terms = effectiveQuery
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const providers = [
    { name: 'Remotive', run: () => fetchRemotive(effectiveQuery, fetchImpl) },
    { name: 'Arbeitnow', run: () => fetchArbeitnow(fetchImpl) },
    { name: 'Himalayas', run: () => fetchHimalayas(fetchImpl) }
  ];

  const settled = await Promise.allSettled(providers.map((p) => p.run()));

  const activeSources = [];
  const sourceErrors = [];
  let combined = [];

  settled.forEach((result, idx) => {
    const providerName = providers[idx].name;
    if (result.status === 'fulfilled') {
      activeSources.push(providerName);
      combined = combined.concat(result.value);
    } else {
      sourceErrors.push({ source: providerName, error: result.reason?.message || 'Unavailable' });
    }
  });

  // Deduplicate by company + title
  const seen = new Set();
  const deduped = [];
  for (const job of combined) {
    const key = `${job.company.toLowerCase()}::${job.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(job);
  }

  // Filter & score against query + user's resume
  const scored = deduped
    .map((job) => {
      const queryHits = matchesQueryScore(job, terms);
      return { job, queryHits };
    })
    .filter(({ job, queryHits }) => {
      if (terms.length > 0 && queryHits === 0) return false;
      if (remoteOnly && !job.remote && !/remote/i.test(job.location)) return false;
      if (internOnly && !/(intern|trainee|junior|entry|associate|graduate)/i.test(`${job.title} ${job.tags.join(' ')}`)) {
        return false;
      }
      return true;
    })
    .map(({ job, queryHits }) => {
      const analysis = analyzeResumeAgainstJD({
        resumeText,
        jdText: job.jdText,
        roleTitle: job.title,
        company: job.company
      });
      return {
        ...job,
        queryHits,
        analysis
      };
    })
    .sort((a, b) =>
      b.analysis.matchScore - a.analysis.matchScore ||
      b.queryHits - a.queryHits ||
      a.company.localeCompare(b.company)
    )
    .slice(0, limit);

  return {
    queryUsed: effectiveQuery,
    totalFetched: deduped.length,
    activeSources,
    sourceErrors,
    jobs: scored
  };
}
