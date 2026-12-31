import {
  AnalysisResult,
  BriefField,
  ClientQuestion,
  DeliverableItem,
  ExtractedItem,
  VagueTermFlag,
} from "./types";

interface VagueRule {
  pattern: RegExp;
  label: string;
  reason: string;
  suggestion: string;
}

const VAGUE_RULES: VagueRule[] = [
  {
    pattern: /\b(modern|clean|sleek|trendy|fresh|minimalist)\b/gi,
    label: "Subjective design vibe",
    reason: "Different people picture completely different layouts, animations, and polish levels.",
    suggestion: "Ask for 2 reference links and confirm how many design revisions are included.",
  },
  {
    pattern: /\b(simple|basic|easy|quick little|lightweight)\b/gi,
    label: "Hidden complexity word",
    reason: "'Simple' often hides complex features like logins, payments, or CMS setup.",
    suggestion: "List the exact pages and features included—and explicitly state what is excluded.",
  },
  {
    pattern: /\b(asap|quickly|fast|soon|urgent|urgently|right away)\b/gi,
    label: "Unanchored timeline",
    reason: "Does not define a real launch date or how fast the client can review drafts.",
    suggestion: "Replace with an exact target date and a 2–3 business day client review window.",
  },
  {
    pattern: /\b(budget is flexible|flexible budget|reasonable price|affordable|cheap|fair price)\b/gi,
    label: "Unspoken budget ceiling",
    reason: "Usually hides an unstated price limit, causing wasted quoting or scope mismatch.",
    suggestion: "Offer 3 concrete budget brackets so the client can pick a realistic range.",
  },
  {
    pattern: /\b(premium|luxury|world-class|like apple|like stripe|like airbnb|something like)\b/gi,
    label: "Brand-vibe comparison",
    reason: "Expresses a feeling rather than functional specs or deliverable boundaries.",
    suggestion: "Ask which specific layout or interaction they like from that reference.",
  },
  {
    pattern: /\b(everyone|all users|small businesses|general public)\b/gi,
    label: "Broad target audience",
    reason: "Too broad to design clear copy, structure, or calls to action.",
    suggestion: "Narrow down to the #1 primary buyer or user type.",
  },
  {
    pattern: /\b(do what you think is best|up to you|surprise me|you decide|creative freedom)\b/gi,
    label: "Unbounded delegation",
    reason: "Delegates taste without locking business goals, often causing mid-project rebuilds.",
    suggestion: "Confirm the core business goal and decision-maker before designing.",
  },
  {
    pattern: /\b(maybe|probably|might need|possibly|etc\.?|and stuff|one more thing|while you'?re at it)\b/gi,
    label: "Scope-creep trigger",
    reason: "Optional items left vague are often silently assumed to be included in the quote.",
    suggestion: "Move unconfirmed 'maybe' items into an explicit Out-of-Scope / Phase 2 list.",
  },
];

/**
 * Verifies whether a candidate quote exists verbatim (case-insensitive) inside rawText.
 * Returns the exact original substring from rawText so highlighting never drifts.
 */
export function findVerbatimQuote(rawText: string, candidate?: string): string | null {
  if (!candidate) return null;
  const cleaned = candidate.trim().replace(/^["'“”]+|["'“”]+$/g, "");
  if (cleaned.length < 2) return null;

  const lowerRaw = rawText.toLowerCase();
  const lowerCand = cleaned.toLowerCase();
  const idx = lowerRaw.indexOf(lowerCand);
  if (idx !== -1) {
    return rawText.slice(idx, idx + cleaned.length);
  }
  return null;
}

function getSentenceAround(rawText: string, index: number, length: number): string {
  const start = Math.max(0, rawText.lastIndexOf(".", index) + 1, rawText.lastIndexOf("\n", index) + 1);
  let end = rawText.length;
  const nextPeriod = rawText.indexOf(".", index + length);
  const nextNewline = rawText.indexOf("\n", index + length);
  if (nextPeriod !== -1) end = Math.min(end, nextPeriod + 1);
  if (nextNewline !== -1) end = Math.min(end, nextNewline);
  const snippet = rawText.slice(start, end).trim();
  return snippet.length <= 160 ? snippet : rawText.slice(index, index + length);
}

/**
 * Layer 1 deterministic vague-word scanner based on Round 1 research taxonomy.
 */
export function scanVagueTerms(rawText: string): VagueTermFlag[] {
  const flags: VagueTermFlag[] = [];
  const seenTerms = new Set<string>();

  for (const rule of VAGUE_RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(rawText)) !== null) {
      const exactTerm = match[0];
      const key = exactTerm.toLowerCase();
      if (seenTerms.has(key)) continue;
      seenTerms.add(key);

      flags.push({
        id: `vague-${flags.length + 1}`,
        term: exactTerm,
        quote: getSentenceAround(rawText, match.index, exactTerm.length),
        reason: rule.reason,
        suggestion: rule.suggestion,
      });
    }
  }
  return flags;
}

/**
 * Improvement #1: Server-side Verbatim Quote-Check Guardrail.
 * Ensures every AI-extracted Confirmed/Unclear item is backed by a real substring in rawText.
 */
export function verifyAndSanitizeAnalysis(
  rawText: string,
  candidate: Omit<AnalysisResult, "quoteStats" | "confirmedCount" | "unclearCount" | "missingCount" | "readinessScore" | "readinessLabel">
): AnalysisResult {
  let totalQuotes = 0;
  let verifiedQuotes = 0;
  let blockedUnverified = 0;

  const verifiedItems: ExtractedItem[] = candidate.items.map((item, i) => {
    const id = item.id || `item-${i + 1}`;
    if (item.status === "missing") {
      return { ...item, id, quote: undefined, verifiedQuote: undefined };
    }
    totalQuotes += 1;
    const exact = findVerbatimQuote(rawText, item.quote);
    if (exact) {
      verifiedQuotes += 1;
      return { ...item, id, quote: exact, verifiedQuote: true };
    }
    // Block unverified AI claim instead of presenting an assumption as fact
    blockedUnverified += 1;
    return {
      ...item,
      id,
      status: "missing",
      value: "To be confirmed (unverified AI claim blocked)",
      quote: undefined,
      reason: "Removed by Quote-Check Guardrail because no verbatim match existed in the pasted text.",
      verifiedQuote: false,
    };
  });

  // Merge deterministic Layer 1 vague flags so nothing is missed
  const ruleVague = scanVagueTerms(rawText);
  const existingTerms = new Set(candidate.vagueFlags.map((v) => v.term.toLowerCase()));
  const mergedVague: VagueTermFlag[] = [];

  for (const vf of candidate.vagueFlags) {
    const exactTerm = findVerbatimQuote(rawText, vf.term);
    const exactQuote = findVerbatimQuote(rawText, vf.quote) || exactTerm;
    if (exactTerm && exactQuote) {
      mergedVague.push({ ...vf, term: exactTerm, quote: exactQuote });
    }
  }
  for (const rv of ruleVague) {
    if (!existingTerms.has(rv.term.toLowerCase())) {
      mergedVague.push(rv);
    }
  }

  // Verify brief fields & deliverables quotes
  const briefFields: BriefField[] = candidate.briefFields.map((bf, i) => {
    const id = bf.id || `bf-${i + 1}`;
    if (bf.status === "tbc") return { ...bf, id, value: "To be confirmed", quote: undefined };
    const exact = findVerbatimQuote(rawText, bf.quote);
    if (exact) return { ...bf, id, quote: exact };
    return { ...bf, id, status: "tbc", value: "To be confirmed", quote: undefined };
  });

  const deliverables: DeliverableItem[] = candidate.deliverables.map((d, i) => {
    const id = d.id || `del-${i + 1}`;
    if (d.status === "tbc") return { ...d, id, quote: undefined, checked: false };
    const exact = findVerbatimQuote(rawText, d.quote);
    if (exact) return { ...d, id, quote: exact, checked: Boolean(d.checked) };
    return { ...d, id, status: "tbc", quote: undefined, checked: false };
  });

  const confirmedCount = verifiedItems.filter((i) => i.status === "confirmed").length;
  const unclearCount = verifiedItems.filter((i) => i.status === "unclear").length + mergedVague.length;
  const missingCount = verifiedItems.filter((i) => i.status === "missing").length;

  const totalSignals = Math.max(1, confirmedCount + unclearCount + missingCount);
  const readinessScore = Math.max(
    5,
    Math.min(100, Math.round((confirmedCount / totalSignals) * 100 - mergedVague.length * 4))
  );
  const readinessLabel: AnalysisResult["readinessLabel"] =
    readinessScore >= 70 && missingCount <= 2
      ? "Ready to Quote"
      : readinessScore >= 40
      ? "Needs Clarification"
      : "High Scope Risk";

  return {
    ...candidate,
    items: verifiedItems,
    vagueFlags: mergedVague,
    briefFields,
    deliverables,
    confirmedCount,
    unclearCount,
    missingCount,
    readinessScore,
    readinessLabel,
    quoteStats: {
      totalQuotes,
      verifiedQuotes,
      blockedUnverified,
    },
  };
}

/**
 * Full zero-API deterministic fallback engine.
 * Guarantees BriefReady works end-to-end even if external AI APIs are unavailable.
 */
export function runLocalRuleAnalysis(rawText: string, note?: string): AnalysisResult {
  const vagueFlags = scanVagueTerms(rawText);
  const items: ExtractedItem[] = [];
  const briefFields: BriefField[] = [];
  const deliverables: DeliverableItem[] = [];
  const questions: ClientQuestion[] = [];

  const matchFirst = (regex: RegExp): string | null => {
    const m = rawText.match(regex);
    return m ? m[0].trim() : null;
  };

  // 1. Deliverables / Page Count
  const delMatch = matchFirst(
    /(\b\d+\s*[-–]?\s*(pages?|screens?|sections?|views?|slides?|posts?|emails?)\b[^.\n]*|\b(landing page|e-?commerce|portfolio|dashboard|mobile app|web app|website|redesign|logo|booking system)\b[^.\n]{0,60})/i
  );
  if (delMatch) {
    items.push({
      id: "rule-deliverables",
      category: "deliverables",
      label: "Deliverables & Scope",
      value: delMatch,
      status: "confirmed",
      quote: delMatch,
    });
    briefFields.push({
      id: "bf-deliverables",
      label: "Core Deliverable",
      value: delMatch,
      status: "confirmed",
      quote: delMatch,
    });
    deliverables.push({
      id: "del-1",
      text: delMatch,
      status: "confirmed",
      quote: delMatch,
      checked: false,
    });
  } else {
    items.push({
      id: "rule-deliverables",
      category: "deliverables",
      label: "Deliverables & Page Count",
      value: "To be confirmed",
      status: "missing",
      reason: "No specific page count, format, or concrete deliverable quantity stated.",
    });
    briefFields.push({
      id: "bf-deliverables",
      label: "Core Deliverable",
      value: "To be confirmed",
      status: "tbc",
    });
    questions.push({
      id: "q-deliverables",
      priority: "must_clarify",
      category: "Deliverables",
      question: "What exact pages, screens, or deliverables do you expect—and what is explicitly out of scope?",
      why: "Prevents quoting a small build when the client expects a multi-page system.",
    });
  }

  // 2. Features / Integrations
  const featMatch = matchFirst(
    /\b(contact form|checkout|stripe|payment|login|auth|cms|blog|booking|whatsapp|search|filter|admin panel|analytics|seo|dark mode|animations?)\b[^.\n]{0,60}/i
  );
  if (featMatch) {
    items.push({
      id: "rule-features",
      category: "features",
      label: "Explicit Features",
      value: featMatch,
      status: "confirmed",
      quote: featMatch,
    });
    briefFields.push({
      id: "bf-features",
      label: "Key Features",
      value: featMatch,
      status: "confirmed",
      quote: featMatch,
    });
    deliverables.push({
      id: "del-2",
      text: `Implement: ${featMatch}`,
      status: "confirmed",
      quote: featMatch,
      checked: false,
    });
  } else {
    items.push({
      id: "rule-features",
      category: "features",
      label: "Functional Features",
      value: "To be confirmed",
      status: "missing",
      reason: "The message does not state what actions users must perform on the product.",
    });
    briefFields.push({
      id: "bf-features",
      label: "Key Features",
      value: "To be confirmed",
      status: "tbc",
    });
    questions.push({
      id: "q-features",
      priority: "must_clarify",
      category: "Features",
      question: "What specific features or integrations (e.g., forms, payments, CMS, logins) must work at launch?",
      why: "Uncovers hidden technical work before estimating hours.",
    });
  }

  // 3. Deadline / Timeline
  const dateMatch = matchFirst(
    /(\b(by|before|on|until|launch(?:ing)?)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?\b|\b\d+\s*(days?|weeks?|months?)\b|\b(next week|this friday|end of month|end of the month)\b)/i
  );
  if (dateMatch) {
    items.push({
      id: "rule-deadline",
      category: "deadline",
      label: "Target Timeline",
      value: dateMatch,
      status: "confirmed",
      quote: dateMatch,
    });
    briefFields.push({
      id: "bf-deadline",
      label: "Target Deadline",
      value: dateMatch,
      status: "confirmed",
      quote: dateMatch,
    });
  } else {
    items.push({
      id: "rule-deadline",
      category: "deadline",
      label: "Deadline & Review Window",
      value: "To be confirmed",
      status: "missing",
      reason: "No concrete launch date or client feedback turnaround is specified.",
    });
    briefFields.push({
      id: "bf-deadline",
      label: "Target Deadline",
      value: "To be confirmed",
      status: "tbc",
    });
    questions.push({
      id: "q-deadline",
      priority: "must_clarify",
      category: "Timeline",
      question: "What is your target launch date, is it tied to a hard event, and can you review drafts within 2–3 business days?",
      why: "Replaces vague urgency with a realistic schedule and feedback commitment.",
    });
  }

  // 4. Content & Assets Ownership
  const contentMatch = matchFirst(
    /([^.\n]{0,40}\b(we(?:'ll| will) provide|i(?:'ll| will) send|already have|client provides?|you write)\b[^.\n]{0,50}\b(copy|text|photos|images|logo|brand|assets|content)\b[^.\n]{0,45}[^.,;!\s]*)/i
  );
  if (contentMatch) {
    items.push({
      id: "rule-content",
      category: "content_assets",
      label: "Content & Asset Ownership",
      value: contentMatch,
      status: "confirmed",
      quote: contentMatch,
    });
    briefFields.push({
      id: "bf-content",
      label: "Content & Assets",
      value: contentMatch,
      status: "confirmed",
      quote: contentMatch,
    });
  } else {
    items.push({
      id: "rule-content",
      category: "content_assets",
      label: "Content & Asset Ownership",
      value: "To be confirmed",
      status: "missing",
      reason: "Unclear who writes the text and supplies images, logo, or brand guidelines.",
    });
    briefFields.push({
      id: "bf-content",
      label: "Content & Assets",
      value: "To be confirmed",
      status: "tbc",
    });
    questions.push({
      id: "q-content",
      priority: "must_clarify",
      category: "Content & Assets",
      question: "Which copy, photos, and brand assets are ready today—and who will create anything missing?",
      why: "Missing text and photos are the #1 cause of stalled freelance launches.",
    });
  }

  // 5. Budget Range
  const budgetMatch = matchFirst(/([$₹€£]\s?\d[\d,]*(?:\s*[-–to]+\s*[$₹€£]?\s?\d[\d,]*)?(?:k|K)?|\bbudget(?:\s+is|\s+around|\s+of)?\s+[$₹€£]?\d[\d,kK]*\b)/i);
  if (budgetMatch) {
    items.push({
      id: "rule-budget",
      category: "budget",
      label: "Budget",
      value: budgetMatch,
      status: "confirmed",
      quote: budgetMatch,
    });
    briefFields.push({
      id: "bf-budget",
      label: "Budget Range",
      value: budgetMatch,
      status: "confirmed",
      quote: budgetMatch,
    });
  } else {
    items.push({
      id: "rule-budget",
      category: "budget",
      label: "Budget & Payment Terms",
      value: "To be confirmed",
      status: "missing",
      reason: "No budget range or milestone payment structure is stated.",
    });
    briefFields.push({
      id: "bf-budget",
      label: "Budget Range",
      value: "To be confirmed",
      status: "tbc",
    });
    questions.push({
      id: "q-budget",
      priority: "must_clarify",
      category: "Budget",
      question: "What budget range are you planning for so I can scope the best option within it?",
      why: "Prevents quoting in the dark and aligns scope with budget upfront.",
    });
  }

  // 6. Revisions & Definition of Done
  const revMatch = matchFirst(/\b(\d+\s*(?:rounds? of )?revisions?|definition of done|sign[- ]?off)\b[^.\n]{0,50}/i);
  if (revMatch) {
    items.push({
      id: "rule-revisions",
      category: "revisions",
      label: "Revisions & Sign-Off",
      value: revMatch,
      status: "confirmed",
      quote: revMatch,
    });
  } else {
    items.push({
      id: "rule-revisions",
      category: "revisions",
      label: "Revisions & Definition of Done",
      value: "To be confirmed",
      status: "missing",
      reason: "Revision cap and final approval criteria are not defined.",
    });
    questions.push({
      id: "q-revisions",
      priority: "nice_to_know",
      category: "Approvals & Revisions",
      question: "Who gives final sign-off, and are 2 rounds of consolidated revisions acceptable before launch?",
      why: "Stops endless revision loops and late-stage stakeholder surprises.",
    });
  }

  // 7. Hosting / Tech Constraints
  const techMatch = matchFirst(/\b(shopify|wordpress|webflow|next\.?js|react|vercel|aws|domain|hosting|figma|wix|squarespace)\b[^.\n]{0,50}/i);
  if (techMatch) {
    items.push({
      id: "rule-tech",
      category: "technical",
      label: "Platform & Tech Constraints",
      value: techMatch,
      status: "confirmed",
      quote: techMatch,
    });
    briefFields.push({
      id: "bf-tech",
      label: "Platform / Tech",
      value: techMatch,
      status: "confirmed",
      quote: techMatch,
    });
  } else {
    items.push({
      id: "rule-tech",
      category: "technical",
      label: "Tech Stack & Account Ownership",
      value: "To be confirmed",
      status: "missing",
      reason: "No preferred platform, hosting, or domain ownership details mentioned.",
    });
    questions.push({
      id: "q-tech",
      priority: "nice_to_know",
      category: "Technical",
      question: "Do you already own a domain/hosting account or prefer a specific platform (e.g., Next.js, Shopify, Webflow)?",
      why: "Avoids surprise platform limits or account setup delays.",
    });
  }

  if (deliverables.length === 0) {
    deliverables.push({
      id: "del-tbc-1",
      text: "Exact deliverables list — To be confirmed with client",
      status: "tbc",
      checked: false,
    });
  }

  return verifyAndSanitizeAnalysis(rawText, {
    engine: "local-rules",
    engineNote:
      note ||
      "Analyzed using Layer 1 deterministic rule scanner & 8-point scope checklist (zero-API fallback).",
    summary:
      "Extracted only explicitly stated requirements with verbatim quotes and flagged vague wording and missing decisions as To be confirmed.",
    items,
    vagueFlags,
    briefFields,
    deliverables,
    questions: questions.slice(0, 7),
  });
}
