"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Copy,
  Download,
  FileText,
  HelpCircle,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import type {
  AnalysisResult,
  BriefField,
  DeliverableItem,
  ExtractedItem,
  ItemStatus,
  VagueTermFlag,
} from "@/lib/types";

type ActiveTab = "audit" | "brief" | "reply";
type ReplyChannel = "whatsapp" | "email";
type AuditFilter = "all" | ItemStatus;
interface RecentReview { id: string; snippet: string; rawText: string; readinessScore: number; result: AnalysisResult; }
const STORAGE_KEY = "briefready_recent_reviews_v1";
const GITHUB_URL = "https://" + "github.com/Rakshitha-developer/briefready";

interface HighlightSegment {
  text: string;
  kind: "plain" | "confirmed" | "unclear";
  isActive: boolean;
}

function dedupeVagueFlags(flags: VagueTermFlag[]): VagueTermFlag[] {
  const sorted = [...flags].sort((a, b) => b.term.length - a.term.length);
  const kept: VagueTermFlag[] = [];
  for (const f of sorted) {
    const t = f.term.trim().toLowerCase();
    if (!t) continue;
    if (kept.some((k) => k.term.trim().toLowerCase().includes(t))) continue;
    kept.push(f);
  }
  return kept;
}

function syncBriefFields(items: ExtractedItem[], existing: BriefField[]): BriefField[] {
  const seen = new Set(existing.map((f) => f.label.trim().toLowerCase()));
  const merged = [...existing];
  for (const item of items) {
    const label = (item.label || item.category || "Scope Detail").replace(/_/g, " ").trim();
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    if (item.status === "confirmed" || item.status === "missing") {
      seen.add(key);
      merged.push({
        id: "sync-" + item.id,
        label,
        value: item.status === "missing" ? "To be confirmed" : item.value,
        status: item.status === "confirmed" ? "confirmed" : "tbc",
        quote: item.quote,
      });
    }
  }
  return merged;
}

function buildHighlightedSegments(
  rawText: string,
  items: ExtractedItem[],
  vagueFlags: VagueTermFlag[],
  activeQuote: string | null
): HighlightSegment[] {
  if (!rawText) return [];

  const lower = rawText.toLowerCase();
  const candidates: Array<{
    start: number;
    end: number;
    kind: "confirmed" | "unclear";
    quote: string;
  }> = [];

  for (const item of items) {
    if (!item.quote || item.status === "missing") continue;
    const q = item.quote.trim();
    if (q.length < 2) continue;
    const idx = lower.indexOf(q.toLowerCase());
    if (idx !== -1) {
      candidates.push({
        start: idx,
        end: idx + q.length,
        kind: item.status === "confirmed" ? "confirmed" : "unclear",
        quote: q,
      });
    }
  }

  for (const flag of vagueFlags) {
    const q = (flag.term || flag.quote || "").trim();
    if (q.length < 2) continue;
    const idx = lower.indexOf(q.toLowerCase());
    if (idx !== -1) {
      candidates.push({
        start: idx,
        end: idx + q.length,
        kind: "unclear",
        quote: q,
      });
    }
  }

  candidates.sort((a, b) => a.start - b.start || b.end - a.end);

  const merged: typeof candidates = [];
  let cursor = 0;
  for (const c of candidates) {
    if (c.start < cursor) continue;
    merged.push(c);
    cursor = c.end;
  }

  const segments: HighlightSegment[] = [];
  let pos = 0;
  const activeLower = activeQuote?.trim().toLowerCase() || "";

  for (const span of merged) {
    if (span.start > pos) {
      segments.push({
        text: rawText.slice(pos, span.start),
        kind: "plain",
        isActive: false,
      });
    }
    const slice = rawText.slice(span.start, span.end);
    segments.push({
      text: slice,
      kind: span.kind,
      isActive: Boolean(
        activeLower &&
          (slice.toLowerCase().includes(activeLower) ||
            activeLower.includes(slice.toLowerCase()))
      ),
    });
    pos = span.end;
  }

  if (pos < rawText.length) {
    segments.push({
      text: rawText.slice(pos),
      kind: "plain",
      isActive: false,
    });
  }

  return segments;
}

export default function HomePage() {
  const [rawText, setRawText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [recentReviews, setRecentReviews] = useState<RecentReview[]>([]);
  useEffect(() => {
    try { const raw = window.localStorage.getItem(STORAGE_KEY); if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) setRecentReviews(arr.slice(0, 5)); } } catch {}
  }, []);
  function saveToHistory(text: string, parsed: AnalysisResult) {
    const clean = text.replace(/\s+/g, " ").trim();
    const entry: RecentReview = { id: "rev-" + Date.now(), snippet: clean.slice(0, 48) + (clean.length > 48 ? "..." : ""), rawText: text, readinessScore: parsed.readinessScore, result: parsed };
    setRecentReviews((prev) => {
      const next = [entry, ...prev.filter((r) => r.rawText.trim() !== text.trim())].slice(0, 5);
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }
  function handleRestoreRecent(entry: RecentReview) {
    setRawText(entry.rawText); setResult(entry.result); setBriefFields(entry.result.briefFields || []); setDeliverables(entry.result.deliverables || []); setSelectedQuestionIds((entry.result.questions || []).map((q) => q.id)); setActiveQuote(null); setAuditFilter("all"); setActiveTab("audit"); setError(null);
  }
  function handleClearHistory() { setRecentReviews([]); try { window.localStorage.removeItem(STORAGE_KEY); } catch {} }

  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [auditFilter, setAuditFilter] = useState<AuditFilter>("all");
  const [activeQuote, setActiveQuote] = useState<string | null>(null);

  const [briefFields, setBriefFields] = useState<BriefField[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>([]);
  const [newDeliverable, setNewDeliverable] = useState("");

  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [replyChannel, setReplyChannel] = useState<ReplyChannel>("whatsapp");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function analyzeText(textToAnalyze: string) {
    const trimmed = textToAnalyze.trim();
    if (!trimmed) {
      setError("Paste a client message first (or pick one of the 4 sample messages above).");
      return;
    }

    setLoading(true);
    setError(null);
    setActiveQuote(null);
    setAuditFilter("all");

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          rawText: trimmed,
          rawRequest: trimmed,
          request: trimmed,
          clientRequest: trimmed,
          requestText: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not analyze this request. Please try again.");
      }
      const rawParsed = data as AnalysisResult;
      const cleanItems = (rawParsed.items || []).map((it) => ({
        ...it,
        label: (it.label || "").trim() || (it.category || "Scope Detail").replace(/_/g, " "),
      }));
      const cleanVague = dedupeVagueFlags(rawParsed.vagueFlags || []);
      const syncedBrief = syncBriefFields(cleanItems, rawParsed.briefFields || []);
      const parsed: AnalysisResult = {
        ...rawParsed,
        items: cleanItems,
        vagueFlags: cleanVague,
        briefFields: syncedBrief,
        confirmedCount: cleanItems.filter((i) => i.status === "confirmed").length,
        unclearCount: cleanItems.filter((i) => i.status === "unclear").length,
        missingCount: cleanItems.filter((i) => i.status === "missing").length,
      };
      setResult(parsed);
      setBriefFields(parsed.briefFields || []);
      setDeliverables(parsed.deliverables || []);
      setSelectedQuestionIds((parsed.questions || []).map((q) => q.id));
      setActiveTab("audit");
      saveToHistory(trimmed, parsed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong while reviewing the request."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSelectSample(sampleText: string) {
    setRawText(sampleText);
    void analyzeText(sampleText);
  }

  function handleClear() {
    setRawText("");
    setResult(null);
    setError(null);
    setActiveQuote(null);
    setBriefFields([]);
    setDeliverables([]);
    setSelectedQuestionIds([]);
  }

  function handleFieldChange(id: string, value: string) {
    setBriefFields((prev) =>
      prev.map((f) =>
        f.id === id
          ? {
              ...f,
              value,
              status:
                value.trim() && !/to be confirmed/i.test(value)
                  ? "confirmed"
                  : "tbc",
            }
          : f
      )
    );
  }

  function handleToggleDeliverable(id: string) {
    setDeliverables((prev) =>
      prev.map((d) => (d.id === id ? { ...d, checked: !d.checked } : d))
    );
  }

  function handleDeliverableText(id: string, text: string) {
    setDeliverables((prev) =>
      prev.map((d) => (d.id === id ? { ...d, text } : d))
    );
  }

  function handleAddDeliverable() {
    const clean = newDeliverable.trim();
    if (!clean) return;
    setDeliverables((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        text: clean,
        status: "tbc",
        checked: false,
      },
    ]);
    setNewDeliverable("");
  }

  function handleDeleteDeliverable(id: string) {
    setDeliverables((prev) => prev.filter((d) => d.id !== id));
  }

  function handleToggleQuestion(id: string) {
    setSelectedQuestionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCopy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setError("Could not copy automatically — you can select and copy the text directly.");
    }
  }

  const formattedBriefMarkdown = useMemo(() => {
    const fieldLines = briefFields.map(
      (f) =>
        `- **${f.label}:** ${f.value}${
          f.status === "tbc" ? " *(To be confirmed)*" : ""
        }`
    );
    const delLines = deliverables.map(
      (d) =>
        `- [${d.checked ? "x" : " "}] ${d.text}${
          d.status === "tbc" ? " *(To be confirmed)*" : ""
        }`
    );
    return [
      "# Project Brief (Confirmed Facts Only)",
      "",
      result?.summary ? `> ${result.summary}` : "",
      "",
      "## Scope Summary",
      ...fieldLines,
      "",
      "## Deliverables Checklist",
      ...(delLines.length > 0 ? delLines : ["- [ ] Deliverables to be confirmed"]),
      "",
      "_Generated with BriefReady — unresolved items stay marked To be confirmed._",
    ]
      .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
      .join("\n");
  }, [briefFields, deliverables, result?.summary]);

  function handleDownloadBrief() {
    const blob = new Blob([formattedBriefMarkdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "BriefReady-Project-Brief.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  const formattedClientReply = useMemo(() => {
    if (!result) return "";
    const chosen = result.questions.filter((q) =>
      selectedQuestionIds.includes(q.id)
    );
    if (chosen.length === 0) {
      return "Select at least one question above to build your ready-to-send client reply.";
    }
    const numbered = chosen.map((q, idx) => `${idx + 1}. ${q.question}`).join("\n");

    if (replyChannel === "whatsapp") {
      return [
        "Hi! Thanks for sharing the project details — excited to help with this.",
        "Before I send an accurate quote and timeline, could you quickly confirm these points?",
        "",
        numbered,
        "",
        "Once you confirm these, I'll send over a clear scope and quote right away!",
      ].join("\n");
    }

    return [
      "Subject: Quick clarifications before I send your project quote",
      "",
      "Hi,",
      "",
      "Thank you for sharing your project details. To make sure my quote and timeline are accurate with no surprises later, could you please confirm the following points?",
      "",
      numbered,
      "",
      "As soon as I have your answers, I'll share a clear project brief, deliverables list, and fixed quote.",
      "",
      "Best regards,",
    ].join("\n");
  }, [result, selectedQuestionIds, replyChannel]);

  const highlightedSegments = useMemo(() => {
    if (!result) return [];
    return buildHighlightedSegments(
      rawText,
      result.items,
      result.vagueFlags,
      activeQuote
    );
  }, [rawText, result, activeQuote]);

  const filteredItems = useMemo(() => {
    if (!result) return [];
    if (auditFilter === "all") return result.items;
    return result.items.filter((item) => item.status === auditFilter);
  }, [result, auditFilter]);

  const readinessTone = useMemo(() => {
    if (!result) return { bar: "bg-slate-300", badge: "bg-slate-100 text-slate-700", label: "" };
    if (result.readinessLabel === "Ready to Quote") {
      return {
        bar: "bg-emerald-500",
        badge: "bg-emerald-50 text-emerald-700 border border-emerald-200",
        label: "Ready to Quote",
      };
    }
    if (result.readinessLabel === "Needs Clarification") {
      return {
        bar: "bg-amber-500",
        badge: "bg-amber-50 text-amber-800 border border-amber-200",
        label: "Needs a Few Answers",
      };
    }
    return {
      bar: "bg-rose-500",
      badge: "bg-rose-50 text-rose-700 border border-rose-200",
      label: "High Risk — Ask Before Quoting",
    };
  }, [result]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Top Brand Header */}
      <header className="bg-gradient-to-r from-teal-950 via-teal-900 to-emerald-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">BriefReady</h1>
              <p className="text-xs text-teal-100/85">
                Turn messy client messages into clear briefs — zero guessed facts
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <nav className="hidden items-center gap-5 text-teal-100/80 md:flex">
              <a href="#workspace" className="transition hover:text-white">Workspace</a>
              <a href="#how-it-protects" className="transition hover:text-white">How It Protects You</a>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 transition hover:text-white">GitHub <ExternalLink className="h-3 w-3" /></a>
            </nav>
            <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-medium text-teal-50 ring-1 ring-white/15">
              <Lock className="h-3.5 w-3.5 text-emerald-300" />
              Private (zero server storage)
            </span>
            {result && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1.5 font-medium text-emerald-200 ring-1 ring-emerald-300/30">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                {result.quoteStats.verifiedQuotes}/{result.quoteStats.totalQuotes} quotes matched word-for-word
              </span>
            )}
            </div>
          </div>
        </div>
      </header>

      <main id="workspace" className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
        {/* Simple 3-Step Guide */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-teal-800 ring-1 ring-teal-200">
              1
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Paste client message</p>
              <p className="text-xs text-slate-500">
                Drop any messy WhatsApp chat, email, or DM — or test a sample below.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-50 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
              2
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Spot clear vs. risky gaps</p>
              <p className="text-xs text-slate-500">
                Separates confirmed facts from vague words and missing decisions.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
              3
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Copy brief & client reply</p>
              <p className="text-xs text-slate-500">
                Edit your brief, download it, and send polite clarifying questions.
              </p>
            </div>
          </div>
        </section>

        {/* Sample Stress-Test Strip */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Try a real-world sample message (1-click test)
            </p>
            <p className="text-xs text-slate-400">
              Tip: Never paste passwords, logins, or private API keys
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_REQUESTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={loading}
                onClick={() => handleSelectSample(sample.text)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:border-teal-400 hover:bg-teal-50/60 disabled:opacity-50"
              >
                <span>{sample.label}</span>
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
                  {sample.tag}
                </span>
              </button>
            ))}
          </div>
        </section>

        {recentReviews.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="mb-2 flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600"><Clock className="h-3.5 w-3.5 text-teal-700" /> Recent reviews (saved only in your browser)</p>
              <button type="button" onClick={handleClearHistory} className="text-xs text-slate-400 transition hover:text-rose-600">Clear history</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentReviews.map((entry) => (
                <button key={entry.id} type="button" onClick={() => handleRestoreRecent(entry)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-700 transition hover:border-teal-400 hover:bg-teal-50/40">
                  <span className="max-w-[220px] truncate">{entry.snippet}</span>
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">{entry.readinessScore}%</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {/* Split-Screen Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Input + Highlighted Source */}
          <div className="space-y-5 lg:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-teal-700" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Client Message
                  </h2>
                </div>
                {rawText && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>

              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={7}
                maxLength={8000}
                placeholder="Paste one client request from WhatsApp, email, or chat here (e.g., 'Need a modern website quickly for my cafe')..."
                className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />

              {error && (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div className="mt-3.5 flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  {rawText.length.toLocaleString()} / 8,000 chars
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void analyzeText(rawText)}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  {loading ? "Reviewing..." : "Review Request"}
                </button>
              </div>
            </section>

            {/* Highlighted Client Message Card */}
            {result && !loading && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Highlighted Client Message
                  </h2>
                  <div className="flex items-center gap-2 text-[11px] font-medium">
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-emerald-800">
                      Confirmed fact
                    </span>
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">
                      Unclear / vague
                    </span>
                  </div>
                </div>
                <p className="mb-3 text-xs text-slate-500">
                  Click any quote on the right to spotlight its exact words below.
                </p>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-7 text-slate-800">
                  {highlightedSegments.map((seg, idx) => {
                    if (seg.kind === "plain") {
                      return <span key={`seg-${idx}`}>{seg.text}</span>;
                    }
                    const baseStyle =
                      seg.kind === "confirmed"
                        ? "bg-emerald-100/90 text-emerald-950"
                        : "bg-amber-100/90 text-amber-950";
                    const ringStyle = seg.isActive
                      ? "ring-2 ring-teal-600 font-semibold shadow-xs"
                      : "";
                    return (
                      <mark
                        key={`seg-${idx}`}
                        className={`rounded px-1 py-0.5 transition ${baseStyle} ${ringStyle}`}
                      >
                        {seg.text}
                      </mark>
                    );
                  })}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                  <span>
                    Engine:{" "}
                    <strong className="font-semibold text-slate-700">
                      {result.engine}
                    </strong>
                  </span>
                  <span className="truncate">{result.engineNote}</span>
                </div>
              </section>
            )}
          </div>

          {/* Right Column: Results Workspace */}
          <div className="space-y-5 lg:col-span-7">
            {loading ? (
              <section className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
                <div className="mb-4 h-10 w-10 animate-spin rounded-full border-4 border-teal-100 border-t-teal-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  Checking your client request...
                </h3>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Separating confirmed facts from vague words and double-checking every quote word-for-word against the original message.
                </p>
              </section>
            ) : !result ? (
              <section className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                  <FileText className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  Paste a client message to see what&apos;s clear vs. missing
                </h3>
                <p className="mt-1.5 max-w-md text-sm text-slate-500">
                  BriefReady highlights exact quotes from the client, flags vague words like{" "}
                  <span className="font-medium text-amber-800">&ldquo;modern&rdquo;</span> or{" "}
                  <span className="font-medium text-amber-800">&ldquo;ASAP&rdquo;</span>, and writes polite questions you can send back right away.
                </p>
              </section>
            ) : (
              <>
                {/* Clarity Summary Card */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        How Clear Is This Request?
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2.5">
                        <span className="text-3xl font-bold tracking-tight text-slate-900">
                          {result.readinessScore}%
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${readinessTone.badge}`}
                        >
                          {readinessTone.label}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("audit");
                          setAuditFilter("confirmed");
                        }}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 transition hover:bg-emerald-100/70"
                      >
                        <div className="text-base font-bold text-emerald-800">
                          {result.confirmedCount}
                        </div>
                        <div className="text-[11px] font-medium text-emerald-700">
                          Confirmed
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("audit");
                          setAuditFilter("unclear");
                        }}
                        className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 transition hover:bg-amber-100/70"
                      >
                        <div className="text-base font-bold text-amber-800">
                          {result.unclearCount}
                        </div>
                        <div className="text-[11px] font-medium text-amber-700">
                          Unclear
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("audit");
                          setAuditFilter("missing");
                        }}
                        className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 transition hover:bg-rose-100/70"
                      >
                        <div className="text-base font-bold text-rose-800">
                          {result.missingCount}
                        </div>
                        <div className="text-[11px] font-medium text-rose-700">
                          Missing
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${readinessTone.bar}`}
                      style={{ width: `${Math.max(4, result.readinessScore)}%` }}
                    />
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {result.summary}
                  </p>
                </section>

                {/* Navigation Tabs */}
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("audit")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
                      activeTab === "audit"
                        ? "bg-white text-teal-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>1. Clear vs. Missing</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("brief")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
                      activeTab === "brief"
                        ? "bg-white text-teal-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <FileText className="h-4 w-4 shrink-0" />
                    <span>2. Draft Brief</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("reply")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
                      activeTab === "reply"
                        ? "bg-white text-teal-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <MessageSquare className="h-4 w-4 shrink-0" />
                    <span>3. Reply to Client</span>
                  </button>
                </div>

                {/* TAB 1: Clear vs. Missing + Vague Words */}
                {activeTab === "audit" && (
                  <div className="space-y-5">
                    {result.vagueFlags.length > 0 && (
                      <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-xs">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                            <AlertTriangle className="h-4 w-4 text-amber-600" />
                            Vague Words to Clarify ({result.vagueFlags.length})
                          </h3>
                          <span className="text-xs text-amber-800/80">
                            Click any word to spotlight it on the left
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {result.vagueFlags.map((flag, idx) => (
                            <button
                              key={`${flag.id}-${idx}`}
                              type="button"
                              onClick={() => setActiveQuote(flag.quote || flag.term)}
                              className="rounded-xl border border-amber-200/80 bg-white p-3.5 text-left transition hover:border-amber-400 hover:shadow-xs"
                            >
                              <div className="mb-1 flex items-center gap-2">
                                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-950">
                                  &ldquo;{flag.term}&rdquo;
                                </span>
                              </div>
                              <p className="text-xs leading-relaxed text-slate-600">
                                {flag.reason}
                              </p>
                              <p className="mt-1.5 text-xs font-medium text-teal-800">
                                Tip: {flag.suggestion}
                              </p>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          What&apos;s Confirmed vs. Missing
                        </h3>
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {(["all", "confirmed", "unclear", "missing"] as AuditFilter[]).map(
                            (filterKey) => (
                              <button
                                key={filterKey}
                                type="button"
                                onClick={() => setAuditFilter(filterKey)}
                                className={`rounded-full px-3 py-1 font-medium capitalize transition ${
                                  auditFilter === filterKey
                                    ? "bg-teal-800 text-white"
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                              >
                                {filterKey}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div className="space-y-3">
                        {filteredItems.length === 0 ? (
                          <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                            No items in this category.
                          </p>
                        ) : (
                          filteredItems.map((item, idx) => {
                            const badgeStyle =
                              item.status === "confirmed"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : item.status === "unclear"
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-rose-50 text-rose-700 border-rose-200";
                            const badgeLabel =
                              item.status === "confirmed"
                                ? "Confirmed"
                                : item.status === "unclear"
                                  ? "Unclear"
                                  : "Missing";

                            return (
                              <div
                                key={`${item.id}-${idx}`}
                                className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 transition hover:border-slate-300"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                      {item.label}
                                    </p>
                                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                                      {item.value}
                                    </p>
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
                                  >
                                    {badgeLabel}
                                  </span>
                                </div>

                                {item.quote && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveQuote(item.quote || null)}
                                    className="mt-2.5 block w-full rounded-lg border-l-2 border-teal-600 bg-white px-3 py-2 text-left text-xs italic text-slate-600 transition hover:bg-teal-50/50"
                                  >
                                    Exact client quote: &ldquo;{item.quote}&rdquo;
                                  </button>
                                )}

                                {item.reason && (
                                  <p className="mt-2 text-xs text-slate-500">
                                    {item.reason}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </section>
                  </div>
                )}

                {/* TAB 2: Editable Draft Brief & Checklist */}
                {activeTab === "brief" && (
                  <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Editable Draft Brief (Confirmed Facts Only)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Click any box to edit. Missing details stay marked &ldquo;To be confirmed&rdquo;.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadBrief}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download .md
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(formattedBriefMarkdown, "brief")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-900"
                        >
                          {copiedKey === "brief" ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Brief
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {briefFields.map((field, idx) => (
                        <div
                          key={`${field.id}-${idx}`}
                          className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <label className="text-xs font-semibold text-slate-700">
                              {field.label}
                            </label>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                field.status === "confirmed"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-200/80 text-slate-600"
                              }`}
                            >
                              {field.status === "confirmed" ? "Confirmed" : "To be confirmed"}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={field.value}
                            onChange={(e) => handleFieldChange(field.id, e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Deliverables Checklist */}
                    <div className="border-t border-slate-100 pt-4">
                      <h4 className="mb-3 text-sm font-semibold text-slate-900">
                        Deliverables Checklist
                      </h4>
                      <div className="space-y-2">
                        {deliverables.map((item, idx) => (
                          <div
                            key={`${item.id}-${idx}`}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/40 px-3 py-2.5"
                          >
                            <input
                              type="checkbox"
                              checked={item.checked}
                              onChange={() => handleToggleDeliverable(item.id)}
                              className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                            />
                            <input
                              type="text"
                              value={item.text}
                              onChange={(e) => handleDeliverableText(item.id, e.target.value)}
                              className={`flex-1 bg-transparent text-sm focus:outline-none ${
                                item.checked ? "text-slate-400 line-through" : "text-slate-800"
                              }`}
                            />
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                item.status === "confirmed"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-200/80 text-slate-600"
                              }`}
                            >
                              {item.status === "confirmed" ? "Confirmed" : "TBC"}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteDeliverable(item.id)}
                              aria-label="Remove item"
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="mt-3 flex gap-2">
                        <input
                          type="text"
                          value={newDeliverable}
                          onChange={(e) => setNewDeliverable(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddDeliverable();
                            }
                          }}
                          placeholder="Add another deliverable..."
                          className="flex-1 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm focus:border-teal-500 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddDeliverable}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                {/* TAB 3: Ready-to-Send Client Reply */}
                {activeTab === "reply" && (
                  <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          <HelpCircle className="h-4 w-4 text-teal-700" />
                          Pick Questions to Ask ({selectedQuestionIds.length} selected)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Sorted by urgency — never re-asks things the client already told you.
                        </p>
                      </div>
                      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setReplyChannel("whatsapp")}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                            replyChannel === "whatsapp"
                              ? "bg-white text-teal-900 shadow-xs"
                              : "text-slate-600"
                          }`}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          WhatsApp
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyChannel("email")}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                            replyChannel === "email"
                              ? "bg-white text-teal-900 shadow-xs"
                              : "text-slate-600"
                          }`}
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Email
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {result.questions.map((q, idx) => {
                        const isSelected = selectedQuestionIds.includes(q.id);
                        return (
                          <label
                            key={`${q.id}-${idx}`}
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                              isSelected
                                ? "border-teal-300 bg-teal-50/40"
                                : "border-slate-200 bg-white opacity-70"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleQuestion(q.id)}
                              className="mt-1 h-4 w-4 rounded border-slate-300 accent-teal-700"
                            />
                            <div className="flex-1">
                              <div className="mb-1 flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    q.priority === "must_clarify"
                                      ? "bg-rose-50 text-rose-700"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {q.priority === "must_clarify"
                                    ? "Ask before quoting"
                                    : "Good to know"}
                                </span>
                                <span className="text-[11px] font-medium text-slate-500">
                                  {q.category}
                                </span>
                              </div>
                              <p className="text-sm font-medium text-slate-900">
                                {q.question}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">{q.why}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div className="border-t border-slate-100 pt-4">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Ready-to-send {replyChannel === "whatsapp" ? "WhatsApp" : "Email"} message
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(formattedClientReply, "reply")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-900"
                        >
                          {copiedKey === "reply" ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Message
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
                        {formattedClientReply}
                      </pre>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
        <section id="how-it-protects" className="border-t border-slate-200 pt-10 pb-4">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900">Why BriefReady Never Guesses</h2>
            <p className="mt-1 text-sm text-slate-500">Built for freelancers and small teams who need honest scope clarity before sending a quote.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <CheckCircle2 className="mb-3 h-5 w-5 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">Word-for-Word Quote Check</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">Every confirmed fact is verified on the server against the client&apos;s exact words. Anything unstated stays marked <strong className="font-semibold text-slate-800">To be confirmed</strong>.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <ShieldCheck className="mb-3 h-5 w-5 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">3-Tier Zero-Crash Reliability</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">Runs on Adaption AI with an automatic fallback to Gemini and a built-in deterministic local rule engine—so reviews keep working even if an external API is unavailable.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <Lock className="mb-3 h-5 w-5 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">Private by Default</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">Client messages are processed with <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">store: false</code> and zero database storage. Recent reviews stay only in your own browser.</p>
            </div>
          </div>
        </section>
      </main>
      <footer className="mt-8 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-slate-500 sm:px-6">
          <p><strong className="font-semibold text-slate-700">BriefReady</strong> · Built solo by Rakshitha Reegan for BuildWithBold Hackathon</p>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-teal-800 hover:underline">View source &amp; AI disclosure on GitHub <ExternalLink className="h-3.5 w-3.5" /></a>
        </div>
      </footer>
    </div>
  );
}
