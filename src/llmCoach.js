import { analyzeResumeAgainstJD, generateFollowUpDraft } from './analyzer.js';

export async function generateCoachSuggestions({
  mode = 'bullets',
  resumeText = '',
  jdText = '',
  company = '',
  role = '',
  candidateName = 'Candidate',
  provider = 'builtin',
  apiKey = '',
  fetchImpl = fetch
}) {
  const analysis = analyzeResumeAgainstJD({
    resumeText,
    jdText,
    roleTitle: role,
    company
  });

  if (!apiKey || provider === 'builtin') {
    if (mode === 'followup') {
      const draft = generateFollowUpDraft(
        { company, role, status: 'Applied', analysis },
        { candidateName }
      );
      return {
        engine: 'Built-in Smart Engine',
        mode,
        content: `Subject: ${draft.subject}\n\n${draft.body}`,
        analysis
      };
    }

    const bullets = analysis.bulletSuggestions.length > 0
      ? analysis.bulletSuggestions.map((b) => `• [${b.skill}] ${b.suggestion}`).join('\n')
      : '• Your resume already covers the key detected skills. Highlight your most relevant project at the top!';

    return {
      engine: 'Built-in Smart Engine',
      mode,
      content: bullets,
      analysis
    };
  }

  const prompt = mode === 'followup'
    ? `Write a concise, genuine 110-word follow-up email from ${candidateName} for the "${role}" role at "${company}". Highlight matching skills (${analysis.matchedSkills.map((s) => s.name).join(', ') || 'relevant projects'}) based strictly on this resume:\n${resumeText.slice(0, 1800)}`
    : `You are a concise internship resume coach. Based strictly on the candidate's real resume below, write 3 tailored resume bullet suggestions (max 1 line each) to better position them for "${role}" at "${company}" without inventing fake experience. Missing skills to consider if truthful: ${analysis.missingSkills.map((s) => s.name).join(', ')}.\n\nResume:\n${resumeText.slice(0, 1800)}\n\nJob Description:\n${jdText.slice(0, 1800)}`;

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) {
      throw new Error(`Gemini API returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) throw new Error('Gemini returned an empty response');
    return { engine: 'Gemini AI (BYOK)', mode, content: text, analysis };
  }

  if (provider === 'openai') {
    const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) {
      throw new Error(`OpenAI API returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('OpenAI returned an empty response');
    return { engine: 'OpenAI (BYOK)', mode, content: text, analysis };
  }

  throw new Error(`Unsupported AI provider: ${provider}`);
}
