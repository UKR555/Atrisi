# NextStep AI — Internship & Job Application Tracker + Resume Match Coach

A lightweight, zero-dependency web app built for students and job seekers to replace messy spreadsheets and manual `Ctrl+F` resume checks.

Built for the **ATRISI "Amplify with AI"** cohort use case (*Recommend Next Steps*).

## Features

1. **Live Job Search & Auto-Match**: Searches real open roles across Remotive, Arbeitnow, and Himalayas (zero API keys needed), strips HTML, scores each posting against your resume, shows missing skills + next step, and lets you import any role into your tracker in 1 click.
2. **Recommended Next Steps Queue**: Automatically ranks what you should do today—upcoming application deadlines, overdue 7-day follow-ups, resume tailoring gaps, and interview prep focus areas.
3. **Resume-vs-Job-Description Analyzer**: Paste any job description (or try the 1-click sample JDs) to get:
   - Instant **Match Score (%)** and readiness badge
   - **Matched Skills** vs. **Missing / Recommended Skills**
   - **JD Summary** (work mode + extracted requirement highlights)
   - **Tailored Resume Bullet Suggestions** for missing skills
4. **1-Click Follow-Up Message Drafts**: Generates a personalized follow-up email/DM prefilled with the company, role, and your strongest matched skills.
5. **Application Tracker & CSV Export**: Filter by status (`Saved`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`), search by company/skill, update statuses inline, upload `.pdf` / `.txt` / `.md` resumes to recalculate all match scores, and export to CSV.
6. **Optional AI Coach Mode & Demo Pitch Guide**: Runs 100% offline with the **Built-in Smart Engine**, supports optional Gemini / OpenAI BYOK keys for bullet/email rewriting, and includes an in-app **30-Second Demo Pitch** guide.

## Quick Start (Local)

```powershell
cd "D:\nextstep-ai"
npm start
```

Then open **http://127.0.0.1:3456** in your browser.

## Run Tests

```powershell
npm test
```

## Project Structure

- `src/localServer.js` & `src/appHandler.js` — Node.js HTTP server & REST API (`/api/workspace`, `/api/jobs/search`, `/api/analyze`, `/api/applications`, `/api/resume`, `/api/export.csv`)
- `api/index.js` & `vercel.json` — Vercel serverless entry point & API rewrite config
- `src/skillsCatalog.js` — Skill & alias catalog across languages, frontend, backend, data/AI, cloud/DevOps, and product skills
- `src/analyzer.js` — Resume-vs-JD matching, JD summarization, bullet suggestions, follow-up generator, and action queue ranking
- `src/jobSearch.js` — Multi-source live job search & HTML-to-text parser
- `src/pdfParser.js` — Zero-dependency pure-Node PDF text extractor (`zlib`)
- `src/llmCoach.js` — Built-in smart coach + optional Gemini/OpenAI BYOK adapter
- `src/store.js` — Local JSON / serverless `/tmp` workspace storage + demo seed data
- `public/` — Responsive single-page frontend (`index.html`, `styles.css`, `app.js`)
- `tests/` — Unit & API integration tests using `node:test`
