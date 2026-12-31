# BriefReady — Evidence-Locked Project Brief Review

**Turn one messy client message into a clear, editable project brief — with zero invented assumptions.**

- **Live App (Vercel):** https://briefready-five-sigma.vercel.app/
- **GitHub Repository:** https://github.com/Rakshitha-developer/briefready
- **Round 1 Plan Deck:** https://drive.google.com/file/d/19xwLvRMRdqYhNsgU_vK4cMbqH7oCLFiI/view?usp=drivesdk
- **Round 2 Plan Deck:**
- https://drive.google.com/file/d/1j-XlKp2ha0TRmFCH4mJm01G8oe1DVQie/view?usp=drive_link
- **Built Solo By:** Rakshitha Reegan (B.Tech IT, Easwari Engineering College, Chennai) — *BuildWithBold Hackathon (BuildX / We Code Coders), Final Round 2*

## The Problem
Freelancers and small teams routinely receive vague, rambling WhatsApp chats or emails (*"make it modern and clean ASAP, budget is flexible, maybe add a portal later"*). Standard AI summarizers silently guess missing requirements, budgets, and deadlines—causing scope creep and unpaid rework.

**BriefReady enforces one strict rule: never present assumptions as facts.**

## Core Workflow (End-to-End)
1. **Paste one raw client message** from WhatsApp, email, or DM (or click one of the 4 built-in messy stress-test samples).
2. **Audit Clear vs. Unclear vs. Missing:** Highlights confirmed facts in green, vague wording in amber, and marks unstated decisions as `To be confirmed`, linking every claim to an exact verbatim quote.
3. **Edit & Export Draft Brief:** Edit any field inline, add/remove/check off deliverables, copy as Markdown, or download `BriefReady-Project-Brief.md`.
4. **Copy a Prioritized Client Reply:** Pick from urgency-ranked clarifying questions (*Ask before quoting* vs. *Good to know*), switch between **WhatsApp** and **Email** tone, and copy in one click—without re-asking anything already confirmed.

## The Three Tracked Improvements (From Round 1 Plan)
1. **Verbatim Quote-Check Guardrail (`src/lib/ruleEngine.ts`):** Every quote returned by the AI is verified server-side as a verbatim substring of the original client text. Unverified claims are blocked automatically, and the header displays the exact match count.
2. **Priority-Ranked WhatsApp / Email Client Reply (`src/app/page.tsx`):** Clarifying questions are ranked into *Ask before quoting* vs. *Good to know*, with checkboxes and instant WhatsApp/Email formatting.
3. **Messy-Input Stress Testing (`src/lib/samples.ts` & `scripts/stress-test.mjs`):** Includes 4 one-click in-app stress tests plus an automated 6-case CLI stress-test suite.

### Automated Stress-Test Scorecard (`scripts/stress-test.mjs`)
| Test Case | HTTP Status | Engine | Verbatim Quotes Verified | Result |
| :--- | :---: | :---: | :---: | :---: |
| 1. Empty input (reject cleanly) | 400 | Guard | N/A | **PASS** |
| 2. Ultra-vague 4-word chat | 200 | `adaption` | 3 / 3 (100%) | **PASS** |
| 3. Messy Chennai coffee WhatsApp | 200 | `adaption` | 13 / 13 (100%) | **PASS** |
| 4. Scope-trap bakery contradiction | 200 | `adaption` | 14 / 14 (100%) | **PASS** |
| 5. Clean video-editing brief | 200 | `adaption` | 11 / 11 (100%) | **PASS** |
| 6. Emoji & casual DM | 200 | `adaption` | 10 / 10 (100%) | **PASS** |

**Total: 6/6 tests passed — 51/51 quotes verified verbatim (100%).**

## Architecture & 3-Tier Reliability
`POST /api/analyze` (`src/app/api/analyze/route.ts`) combines a deterministic Layer 1 vague-word scanner with a 3-tier zero-crash pipeline:

1. **Tier 1 — Adaption AI (Primary):** Calls Adaption Responses API using `gemma-4-26b-a4b-it` with `store: false` (zero server retention).
2. **Tier 2 — Google Gemini 2.5 Flash (Optional Fallback):** Automatically activates if Adaption AI is unavailable and `GEMINI_API_KEY` is configured.
3. **Tier 3 — Local Rule Engine (Always-On Zero-Crash Backup):** Deterministic TypeScript analyzer (`src/lib/ruleEngine.ts`) requiring zero API keys so the app never fails during live demos.

## Privacy & Responsible Design
- **Zero server storage:** Client messages are processed in memory only (`store: false` on Adaption AI; no database logging).
- **Clear safety reminder:** The UI reminds users never to paste passwords, logins, or private API keys.

## Tech Stack & AI / API Disclosure (Rule 7)
- **Framework & UI:** Next.js 16.5.3 (App Router, Turbopack), React, TypeScript, Tailwind CSS, Lucide Icons, deployed on Vercel.
- **AI Models & APIs:**
  - **Adaption AI** (`gemma-4-26b-a4b-it` via Responses API) — primary runtime extraction engine.
  - **Google Gemini 2.5 Flash** — optional fallback runtime engine.
  - **NotebookLM** — used during Round 1 research to synthesize pain points across 10 `r/freelance` threads.
  - **AI Coding Assistant (Gemini)** — used for architecture discussion, TypeScript/UI scaffolding, debugging, and stress-test generation; all code was reviewed, tested, and deployed by the author.

## Run Locally
```bash
git clone https://github.com/Rakshitha-developer/briefready.git
cd briefready
npm install
npm run dev
```

Create `.env.local` in the project root with `ADAPTION_API_KEY=your_key_here` (and optionally `GEMINI_API_KEY`). Run `node scripts/stress-test.mjs` to execute the 6-case stress test.

## Solo Contribution Statement
This entire project—problem research, Round 1 plan, Next.js frontend, deterministic vague-word scanner, verbatim quote-check guardrail, 3-tier `/api/analyze` backend, automated stress-test suite, and Vercel production deployment—was built solo by **Rakshitha Reegan** inside the official Round 2 build window (31 Dec 2026 – 2 Jan 2027).
