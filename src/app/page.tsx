"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  FileText,
  Flag,
  HelpCircle,
  Loader2,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SAMPLE_REQUESTS } from "../lib/samples";
import {
  AnalysisResult,
  BriefField,
  DeliverableItem,
} from "../lib/types";

type ActiveTab = "audit" | "brief" | "questions";
type ReplyTone = "whatsapp" | "email";

interface HighlightSpan {
  start: number;
  end: number;
  type: "confirmed" | "unclear";
  text: string;
}

function buildHighlightedSegments(
  rawText: string,
  result: AnalysisResult | null,
  activeQuote: string | null
) {
  if (!result) return [{ text: rawText, type: "plain" as const, active: false }];

  const spans: HighlightSpan[] = [];
  const lower = rawText.toLowerCase();

  const pushQuote = (quote: string | undefined, type: "confirmed" | "unclear") => {
    if (!quote || quote.trim().length < 2) return;
    const idx = lower.indexOf(quote.toLowerCase());
    if (idx === -1) return;
    spans.push({ start: idx, end: idx + quote.length, type, text: rawText.slice(idx, idx + quote.length) });
  };

  result.items.forEach((item) => {
    if (item.status === "confirmed") pushQuote(item.quote, "confirmed");
    if (item.status === "unclear") pushQuote(item.quote, "unclear");
  });
  result.vagueFlags.forEach((vf) => pushQuote(vf.term, "unclear"));

  // Sort by start, prefer shorter/more specific highlights if overlapping
  spans.sort((a, b) => a.start - b.start || a.end - b.end);

  const nonOverlapping: HighlightSpan[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start >= cursor) {
      nonOverlapping.push(sp);
      cursor = sp.end;
    }
  }

  const segments: Array<{
    text: string;
    type: "plain" | "confirmed" | "unclear";
    active: boolean;
  }> = [];

  let pos = 0;
  for (const sp of nonOverlapping) {
    if (sp.start > pos) {
      segments.push({ text: rawText.slice(pos, sp.start), type: "plain", active: false });
    }
    const isActive =
      Boolean(activeQuote) &&
      (sp.text.toLowerCase().includes(activeQuote!.toLowerCase()) ||
        activeQuote!.toLowerCase().includes(sp.text.toLowerCase()));
    segments.push({ text: sp.text, type: sp.type, active: isActive });
    pos = sp.end;
  }
  if (pos < rawText.length) {
    segments.push({ text: rawText.slice(pos), type: "plain", active: false });
  }
  return segments;
}

export default function BriefReadyPage() {
  const [requestText, setRequestText] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [briefFields, setBriefFields] = useState<BriefField[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [replyTone, setReplyTone] = useState<ReplyTone>("whatsapp");
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function handleAnalyze(customText?: string) {
    const textToUse = (customText ?? requestText).trim();
    if (textToUse.length < 5) {
      setError("Paste a client project request first (at least 5 characters).");
      return;
    }

    setError(null);
    setLoading(true);
    setActiveQuote(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestText: textToUse }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Analysis failed. Please try again.");
        return;
      }

      const typed = data as AnalysisResult;
      setResult(typed);
      setBriefFields(typed.briefFields);
      setDeliverables(typed.deliverables);
      setSelectedQuestionIds(typed.questions.map((q) => q.id));
      setActiveTab("audit");
    } catch {
      setError("Network error while analyzing. Please check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  function handleClear() {
    setRequestText("");
    setResult(null);
    setBriefFields([]);
    setDeliverables([]);
    setSelectedQuestionIds([]);
    setActiveQuote(null);
    setError(null);
  }

  function copyToClipboard(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  const formattedBriefMarkdown = useMemo(() => {
    const fieldLines = briefFields.map(
      (f) => `- **${f.label}:** ${f.value}${f.status === "tbc" ? " *(To be confirmed)*" : ""}`
    );
    const delLines = deliverables.map(
      (d) => `- [${d.checked ? "x" : " "}] ${d.text}${d.status === "tbc" ? " *(To be confirmed)*" : ""}`
    );
    return [
      "# Project Brief (Draft — Confirmed Details Only)",
      "",
      "## Summary",
      result?.summary || "",
      "",
      "## Key Details",
      ...fieldLines,
      "",
      "## Deliverables Checklist",
      ...delLines,
      "",
      "---",
      "Generated with BriefReady (unresolved fields marked To be confirmed).",
    ].join("\n");
  }, [briefFields, deliverables, result]);

  const formattedClientReply = useMemo(() => {
    if (!result) return "";
    const chosen = result.questions.filter((q) => selectedQuestionIds.includes(q.id));
    const must = chosen.filter((q) => q.priority === "must_clarify");
    const nice = chosen.filter((q) => q.priority === "nice_to_know");

    if (replyTone === "whatsapp") {
      const lines = [
        "Hi! Thanks for sharing the project details — excited to help with this.",
        "Before I send an accurate quote and timeline, could you quickly confirm these points?",
        "",
      ];
      let idx = 1;
      for (const q of [...must, ...nice]) {
        lines.push(`${idx}. ${q.question}`);
        idx += 1;
      }
      lines.push("", "Once you confirm these, I'll send over a clear scope and quote right away!");
      return lines.join("\n");
    }

    const emailLines = [
      "Subject: Quick clarifications before I send your project quote",
      "",
      "Hi there,",
      "",
      "Thank you for reaching out with your project request. To make sure my quote and timeline match exactly what you have in mind (with zero surprises later), could you clarify the following details?",
      "",
    ];
    if (must.length > 0) {
      emailLines.push("Essential before quoting:");
      must.forEach((q, i) => emailLines.push(`${i + 1}. ${q.question}`));
      emailLines.push("");
    }
    if (nice.length > 0) {
      emailLines.push("Helpful to confirm:");
      nice.forEach((q, i) => emailLines.push(`${i + 1}. ${q.question}`));
      emailLines.push("");
    }
    emailLines.push(
      "As soon as I have your answers, I'll share a finalized brief, deliverables checklist, and quote.",
      "",
      "Best regards,"
    );
    return emailLines.join("\n");
  }, [result, selectedQuestionIds, replyTone]);

  const highlightedSegments = useMemo(
    () => buildHighlightedSegments(requestText, result, activeQuote),
    [requestText, result, activeQuote]
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#0F4C5C] text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">
                BriefReady
              </h1>
              <p className="text-xs text-slate-500">
                Evidence-locked project brief review — zero invented assumptions
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 font-medium text-[#0F4C5C]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Zero server storage
            </span>
            {result && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-medium text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {result.quoteStats.verifiedQuotes}/{result.quoteStats.totalQuotes} quotes verified verbatim
                {result.quoteStats.blockedUnverified > 0
                  ? ` · ${result.quoteStats.blockedUnverified} unverified blocked`
                  : ""}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Split-Screen Workspace */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6">
        {/* Sample Test Cases Bar (Improvement #3) */}
        <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Try a real-world messy request (1-click stress tests)
            </span>
            <span className="text-xs text-slate-400">
              Never paste passwords, logins, or private API keys
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_REQUESTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  setRequestText(sample.text);
                  handleAnalyze(sample.text);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition cursor-pointer"
              >
                <span>{sample.label}</span>
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200">
                  {sample.tag}
                </span>
              </button>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Original Request & Live Highlighted Proof */}
          <section className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <label
                  htmlFor="client-request"
                  className="text-sm font-semibold text-slate-900 flex items-center gap-2"
                >
                  <FileText className="h-4 w-4 text-[#0F4C5C]" />
                  Original Client Request
                </label>
                {requestText && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>

              <textarea
                id="client-request"
                rows={7}
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                placeholder="Paste one raw client message from WhatsApp, email, or chat here (e.g., 'Build a modern website quickly for my cafe')..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#0F4C5C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />

              {error && (
                <p className="mt-2 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {error}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  {requestText.length} / 8,000 chars
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleAnalyze()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C5C] hover:bg-[#0B3946] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Reviewing…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Review Brief
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Side-by-Side Highlighted Proof Box */}
            {result && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Evidence-Locked Source View
                  </h2>
                  <div className="flex items-center gap-2 text-[11px] font-medium">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5">
                      Confirmed
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5">
                      Unclear / Vague
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Click any quote on the right to spotlight its exact wording below.
                </p>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {highlightedSegments.map((seg, i) => {
                    if (seg.type === "confirmed") {
                      return (
                        <mark
                          key={i}
                          className={`rounded px-1 py-0.5 transition ${
                            seg.active
                              ? "bg-emerald-300 text-emerald-950 ring-2 ring-emerald-600 font-medium"
                              : "bg-emerald-100 text-emerald-950"
                          }`}
                        >
                          {seg.text}
                        </mark>
                      );
                    }
                    if (seg.type === "unclear") {
                      return (
                        <mark
                          key={i}
                          className={`rounded px-1 py-0.5 transition ${
                            seg.active
                              ? "bg-amber-300 text-amber-950 ring-2 ring-amber-600 font-medium"
                              : "bg-amber-100 text-amber-950"
                          }`}
                        >
                          {seg.text}
                        </mark>
                      );
                    }
                    return <span key={i}>{seg.text}</span>;
                  })}
                </div>
                <p className="mt-3 text-[11px] text-slate-400">
                  Engine: <strong className="text-slate-600">{result.engine}</strong> — {result.engineNote}
                </p>
              </div>
            )}
          </section>

          {/* RIGHT COLUMN: Readiness Meter + Tabs (Audit / Editable Brief / Priority Questions) */}
          <section className="lg:col-span-7 space-y-4">
            {!result ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <div className="mx-auto mb-3 h-12 w-12 rounded-2xl bg-teal-50 text-[#0F4C5C] flex items-center justify-center">
                  <ClipboardCheck className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  Paste a client message to start your brief review
                </h2>
                <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
                  BriefReady separates <strong>Confirmed</strong> facts from{" "}
                  <strong>Unclear</strong> wording and <strong>Missing</strong> decisions—quoting
                  the original text so nothing is silently invented.
                </p>
              </div>
            ) : (
              <>
                {/* Scope Readiness Meter */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Scope Readiness Meter
                      </span>
                      <div className="flex items-center gap-2.5 mt-1">
                        <span className="text-2xl font-bold text-slate-900">
                          {result.readinessScore}%
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                            result.readinessLabel === "Ready to Quote"
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : result.readinessLabel === "Needs Clarification"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-rose-50 text-rose-800 border-rose-200"
                          }`}
                        >
                          {result.readinessLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span className="rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1">
                        {result.confirmedCount} Confirmed
                      </span>
                      <span className="rounded-lg bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1">
                        {result.unclearCount} Unclear
                      </span>
                      <span className="rounded-lg bg-rose-50 text-rose-800 border border-rose-200 px-2.5 py-1">
                        {result.missingCount} Missing
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        result.readinessScore >= 70
                          ? "bg-emerald-600"
                          : result.readinessScore >= 40
                          ? "bg-amber-500"
                          : "bg-rose-500"
                      }`}
                      style={{ width: `${result.readinessScore}%` }}
                    />
                  </div>
                  <p className="mt-3 text-sm text-slate-600">{result.summary}</p>
                </div>

                {/* Tab Navigation */}
                <div className="flex rounded-xl bg-slate-200/70 p-1 text-sm font-medium">
                  {(
                    [
                      { id: "audit", label: "1. Audit & Vague Words", icon: Flag },
                      { id: "brief", label: "2. Editable Brief & Checklist", icon: Edit3 },
                      { id: "questions", label: "3. Client Questions", icon: MessageSquare },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs sm:text-sm transition cursor-pointer ${
                          active
                            ? "bg-white text-[#0F4C5C] font-semibold shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: AUDIT & VAGUE-WORD RADAR */}
                {activeTab === "audit" && (
                  <div className="space-y-4">
                    {/* Vague-Word Radar */}
                    {result.vagueFlags.length > 0 && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
                        <h3 className="text-sm font-semibold text-amber-950 flex items-center gap-2 mb-3">
                          <Flag className="h-4 w-4 text-amber-700" />
                          Vague-Word Radar ({result.vagueFlags.length} flagged)
                        </h3>
                        <div className="space-y-2.5">
                          {result.vagueFlags.map((vf) => (
                            <div
                              key={vf.id}
                              onClick={() => setActiveQuote(vf.term)}
                              className="rounded-xl bg-white border border-amber-200/80 p-3.5 hover:border-amber-400 transition cursor-pointer"
                            >
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 text-xs font-bold">
                                  &ldquo;{vf.term}&rdquo;
                                </span>
                                <span className="text-xs text-slate-600">{vf.reason}</span>
                              </div>
                              <p className="text-xs text-[#0F4C5C] font-medium">
                                Fix: {vf.suggestion}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Confirmed / Unclear / Missing Breakdown */}
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Scope Audit Breakdown
                      </h3>
                      {result.items.map((item) => {
                        const badgeStyle =
                          item.status === "confirmed"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : item.status === "unclear"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-rose-50 text-rose-800 border-rose-200";
                        const statusLabel =
                          item.status === "confirmed"
                            ? "Confirmed"
                            : item.status === "unclear"
                            ? "Unclear"
                            : "Missing";

                        return (
                          <div
                            key={item.id}
                            onClick={() => item.quote && setActiveQuote(item.quote)}
                            className={`rounded-xl border border-slate-200 p-3.5 transition ${
                              item.quote
                                ? "hover:border-[#0F4C5C] cursor-pointer"
                                : "bg-slate-50/60"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <span className="text-sm font-semibold text-slate-900">
                                {item.label}
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyle}`}
                              >
                                {statusLabel}
                              </span>
                            </div>
                            <p className="text-sm text-slate-700">{item.value}</p>
                            {item.quote && (
                              <p className="mt-2 text-xs text-slate-500 bg-slate-50 border-l-2 border-[#0F4C5C] pl-2.5 py-1 italic">
                                Quote: &ldquo;{item.quote}&rdquo;
                              </p>
                            )}
                            {item.reason && (
                              <p className="mt-1.5 text-xs text-slate-500">{item.reason}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 2: EDITABLE BRIEF & DELIVERABLES CHECKLIST */}
                {activeTab === "brief" && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Editable Draft Brief (Confirmed Facts Only)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Click any field to edit. Unresolved items stay marked To be confirmed.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(formattedBriefMarkdown, "brief")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C5C] hover:bg-[#0B3946] px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        {copiedKey === "brief" ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied Brief!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy Brief + Checklist
                          </>
                        )}
                      </button>
                    </div>

                    <div className="space-y-3">
                      {briefFields.map((field, idx) => (
                        <div
                          key={field.id}
                          className="rounded-xl border border-slate-200 p-3 bg-slate-50/50"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-semibold text-slate-600">
                              {field.label}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                                field.status === "confirmed"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-slate-100 text-slate-600 border-slate-300"
                              }`}
                            >
                              {field.status === "confirmed" ? "Confirmed" : "To be confirmed"}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={field.value}
                            onChange={(e) => {
                              const next = [...briefFields];
                              next[idx] = {
                                ...field,
                                value: e.target.value,
                                status:
                                  e.target.value.trim().toLowerCase() === "to be confirmed" ||
                                  e.target.value.trim() === ""
                                    ? "tbc"
                                    : "confirmed",
                              };
                              setBriefFields(next);
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-[#0F4C5C] focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Deliverables Checklist */}
                    <div className="pt-2 border-t border-slate-200">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-sm font-semibold text-slate-900">
                          Deliverables Checklist
                        </h4>
                        <button
                          type="button"
                          onClick={() =>
                            setDeliverables([
                              ...deliverables,
                              {
                                id: `del-custom-${Date.now()}`,
                                text: "New deliverable — To be confirmed",
                                status: "tbc",
                                checked: false,
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add item
                        </button>
                      </div>

                      <div className="space-y-2">
                        {deliverables.map((del, idx) => (
                          <div
                            key={del.id}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5"
                          >
                            <input
                              type="checkbox"
                              checked={del.checked}
                              onChange={(e) => {
                                const next = [...deliverables];
                                next[idx] = { ...del, checked: e.target.checked };
                                setDeliverables(next);
                              }}
                              className="h-4 w-4 rounded accent-[#0F4C5C]"
                            />
                            <input
                              type="text"
                              value={del.text}
                              onChange={(e) => {
                                const next = [...deliverables];
                                next[idx] = { ...del, text: e.target.value };
                                setDeliverables(next);
                              }}
                              className="flex-1 text-sm text-slate-800 focus:outline-none"
                            />
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border shrink-0 ${
                                del.status === "confirmed"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-slate-100 text-slate-600 border-slate-300"
                              }`}
                            >
                              {del.status === "confirmed" ? "Confirmed" : "TBC"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: PRIORITY-RANKED CLIENT QUESTIONS (Improvement #2) */}
                {activeTab === "questions" && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                          <HelpCircle className="h-4 w-4 text-[#0F4C5C]" />
                          Prioritized Client Questions ({selectedQuestionIds.length} selected)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Ranked by urgency — never re-asks details already confirmed.
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 p-1 text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => setReplyTone("whatsapp")}
                          className={`rounded-md px-2.5 py-1 cursor-pointer ${
                            replyTone === "whatsapp"
                              ? "bg-white text-[#0F4C5C] shadow-xs font-semibold"
                              : "text-slate-600"
                          }`}
                        >
                          WhatsApp
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyTone("email")}
                          className={`rounded-md px-2.5 py-1 cursor-pointer ${
                            replyTone === "email"
                              ? "bg-white text-[#0F4C5C] shadow-xs font-semibold"
                              : "text-slate-600"
                          }`}
                        >
                          Email
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {result.questions.map((q) => {
                        const checked = selectedQuestionIds.includes(q.id);
                        return (
                          <label
                            key={q.id}
                            className={`flex items-start gap-3 rounded-xl border p-3.5 transition cursor-pointer ${
                              checked
                                ? "border-teal-200 bg-teal-50/30"
                                : "border-slate-200 bg-slate-50/50 opacity-70"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedQuestionIds((prev) =>
                                  prev.includes(q.id)
                                    ? prev.filter((id) => id !== q.id)
                                    : [...prev, q.id]
                                )
                              }
                              className="mt-1 h-4 w-4 accent-[#0F4C5C]"
                            />
                            <div className="flex-1">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                                    q.priority === "must_clarify"
                                      ? "bg-rose-50 text-rose-800 border-rose-200"
                                      : "bg-slate-100 text-slate-700 border-slate-200"
                                  }`}
                                >
                                  {q.priority === "must_clarify"
                                    ? "Must clarify before quoting"
                                    : "Nice to know"}
                                </span>
                                <span className="text-[11px] font-medium text-slate-500">
                                  {q.category}
                                </span>
                              </div>
                              <p className="text-sm font-medium text-slate-900">{q.question}</p>
                              <p className="text-xs text-slate-500 mt-0.5">{q.why}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {/* Ready-to-Send Preview */}
                    <div className="pt-3 border-t border-slate-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Ready-to-Send {replyTone === "whatsapp" ? "WhatsApp" : "Email"} Message
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(formattedClientReply, "reply")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C5C] hover:bg-[#0B3946] px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
                        >
                          {copiedKey === "reply" ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied Message!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Client Reply
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                        {formattedClientReply}
                      </pre>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
