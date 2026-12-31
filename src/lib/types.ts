export type ItemStatus = "confirmed" | "unclear" | "missing";

export type ScopeCategory =
  | "deliverables"
  | "features"
  | "content_assets"
  | "deadline"
  | "budget"
  | "revisions"
  | "approvers"
  | "technical"
  | "exclusions"
  | "responsibilities";

export interface ExtractedItem {
  id: string;
  category: ScopeCategory;
  label: string;
  value: string;
  status: ItemStatus;
  quote?: string;
  reason?: string;
  verifiedQuote?: boolean;
}

export interface VagueTermFlag {
  id: string;
  term: string;
  quote: string;
  reason: string;
  suggestion: string;
}

export interface BriefField {
  id: string;
  label: string;
  value: string;
  status: "confirmed" | "tbc";
  quote?: string;
}

export interface DeliverableItem {
  id: string;
  text: string;
  status: "confirmed" | "tbc";
  quote?: string;
  checked: boolean;
}

export interface ClientQuestion {
  id: string;
  priority: "must_clarify" | "nice_to_know";
  category: string;
  question: string;
  why: string;
}

export interface AnalysisResult {
  engine: "adaption" | "gemini" | "local-rules";
  engineNote: string;
  summary: string;
  readinessScore: number;
  readinessLabel: "Ready to Quote" | "Needs Clarification" | "High Scope Risk";
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  quoteStats: {
    totalQuotes: number;
    verifiedQuotes: number;
    blockedUnverified: number;
  };
  items: ExtractedItem[];
  vagueFlags: VagueTermFlag[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  questions: ClientQuestion[];
}
