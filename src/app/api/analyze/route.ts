import { NextResponse } from "next/server";
import {
  runLocalRuleAnalysis,
  verifyAndSanitizeAnalysis,
} from "../../../lib/ruleEngine";
import {
  BriefField,
  ClientQuestion,
  DeliverableItem,
  ExtractedItem,
  VagueTermFlag,
} from "../../../lib/types";

interface RawAIPayload {
  summary?: string;
  items?: ExtractedItem[];
  vagueFlags?: VagueTermFlag[];
  briefFields?: BriefField[];
  deliverables?: DeliverableItem[];
  questions?: ClientQuestion[];
}

const SYSTEM_INSTRUCTIONS = `You are BriefReady, a strict project-brief auditor for freelancers and small teams.
Your #1 rule: NEVER invent, assume, or extrapolate requirements that are not explicitly written in the client's message.

Analyze ONE pasted client project request and return ONLY valid JSON (no markdown fences, no extra commentary) with this exact schema:
{
  "summary": "1-2 sentence neutral summary of what the client explicitly asked for and what is still missing.",
  "items": [
    {
      "id": "item-1",
      "category": "deliverables|features|content_assets|deadline|budget|revisions|approvers|technical|exclusions|responsibilities",
      "label": "Short field label (e.g., Deliverables & Page Count)",
      "value": "Confirmed value OR 'To be confirmed' if missing",
      "status": "confirmed|unclear|missing",
      "quote": "EXACT verbatim substring copied character-for-character from the client's message (REQUIRED for confirmed and unclear; omit for missing)",
      "reason": "Brief explanation of why it is unclear or why missing it causes rework"
    }
  ],
  "vagueFlags": [
    {
      "id": "vague-1",
      "term": "Exact vague word/phrase from input (e.g., modern, simple, ASAP, maybe)",
      "quote": "EXACT verbatim sentence/phrase from input containing that term",
      "reason": "Why this wording creates scope risk",
      "suggestion": "Concrete way to clarify it"
    }
  ],
  "briefFields": [
    {
      "id": "bf-1",
      "label": "Project Goal / Deliverable / Target Audience / Timeline / Budget / Content Owner / Platform / Out of Scope",
      "value": "ONLY confirmed detail, otherwise 'To be confirmed'",
      "status": "confirmed|tbc",
      "quote": "EXACT verbatim substring from input when confirmed"
    }
  ],
  "deliverables": [
    {
      "id": "del-1",
      "text": "Concrete deliverable item (or 'To be confirmed' placeholder if none specified)",
      "status": "confirmed|tbc",
      "quote": "EXACT verbatim substring from input when confirmed",
      "checked": false
    }
  ],
  "questions": [
    {
      "id": "q-1",
      "priority": "must_clarify|nice_to_know",
      "category": "Deliverables|Timeline|Budget|Content|Features|Approvals|Technical",
      "question": "Short, polite, specific question for the client (NEVER re-ask something already confirmed)",
      "why": "1-line reason why this question prevents rework"
    }
  ]
}

STRICT RULES:
1. Check all core scope areas: Deliverables/Page Count, Features, Content/Asset Ownership, Deadline/Review Window, Budget, Revisions/Definition of Done, Approvers, Technical Constraints, and Exclusions.
2. Every 'confirmed' or 'unclear' item MUST copy 'quote' VERBATIM from the input text. If it is not written in the input, mark status as 'missing' and value as 'To be confirmed'.
3. Keep 'questions' concise (4 to 7 questions max), prioritized with 'must_clarify' first, and NEVER re-ask a detail the client already clearly stated.
4. Detect conflicting dates, vague words ('modern', 'simple', 'ASAP', 'quickly', 'maybe', 'flexible budget'), and implied assumptions.`;

function extractJsonObject(raw: string): RawAIPayload | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as RawAIPayload;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as RawAIPayload;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callAdaptionAI(rawText: string): Promise<RawAIPayload | null> {
  const apiKey = process.env.ADAPTION_API_KEY;
  if (!apiKey || apiKey === "your_adaption_api_key_here") return null;

  const baseUrl = (
    process.env.ADAPTION_API_BASE_URL || "[https://api.prod.adaptionlabs.ai](https://api.prod.adaptionlabs.ai)"
  ).replace(/\/$/, "");
  const model = process.env.ADAPTION_MODEL || "qwen3.5-397b";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch(`${baseUrl}/api/v1/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        instructions: SYSTEM_INSTRUCTIONS,
        input: `Client project request:\n"""\n${rawText}\n"""`,
        temperature: 0.1,
        store: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      output_text?: string;
      output?: Array<{ content?: Array<{ text?: string }> }>;
    };
    const text =
      data.output_text ||
      data.output
        ?.flatMap((o) => o.content || [])
        .map((c) => c.text || "")
        .join("\n") ||
      "";
    return extractJsonObject(text);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function callGeminiAI(rawText: string): Promise<RawAIPayload | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(
      `[https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$](https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$){encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTIONS }] },
          contents: [
            {
              role: "user",
              parts: [{ text: `Client project request:\n"""\n${rawText}\n"""` }],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return extractJsonObject(text);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildVerifiedResult(
  rawText: string,
  payload: RawAIPayload,
  engine: "adaption" | "gemini",
  engineNote: string
) {
  return verifyAndSanitizeAnalysis(rawText, {
    engine,
    engineNote,
    summary:
      payload.summary ||
      "Separated confirmed client requirements, unclear wording, and missing scope decisions.",
    items: Array.isArray(payload.items) ? payload.items : [],
    vagueFlags: Array.isArray(payload.vagueFlags) ? payload.vagueFlags : [],
    briefFields: Array.isArray(payload.briefFields) ? payload.briefFields : [],
    deliverables: Array.isArray(payload.deliverables) ? payload.deliverables : [],
    questions: Array.isArray(payload.questions)
      ? payload.questions.slice(0, 7)
      : [],
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { requestText?: string };
    const rawText = (body.requestText || "").trim();

    if (rawText.length < 5) {
      return NextResponse.json(
        { error: "Please paste a project request (at least 5 characters)." },
        { status: 400 }
      );
    }

    if (rawText.length > 8000) {
      return NextResponse.json(
        { error: "Please keep the pasted request under 8,000 characters." },
        { status: 400 }
      );
    }

    // Tier 1: Adaption AI (zero-storage Responses API)
    const adaptionPayload = await callAdaptionAI(rawText);
    if (adaptionPayload && Array.isArray(adaptionPayload.items) && adaptionPayload.items.length > 0) {
      return NextResponse.json(
        buildVerifiedResult(
          rawText,
          adaptionPayload,
          "adaption",
          "Analyzed with Adaption AI (store: false) + Layer 1 Vague-Word Scanner + Verbatim Quote-Check Guardrail."
        )
      );
    }

    // Tier 2: Google Gemini API automatic fallback
    const geminiPayload = await callGeminiAI(rawText);
    if (geminiPayload && Array.isArray(geminiPayload.items) && geminiPayload.items.length > 0) {
      return NextResponse.json(
        buildVerifiedResult(
          rawText,
          geminiPayload,
          "gemini",
          "Analyzed with Gemini 2.5 Flash (automatic fallback) + Layer 1 Vague-Word Scanner + Verbatim Quote-Check Guardrail."
        )
      );
    }

    // Tier 3: Zero-crash deterministic local rule engine
    const fallback = runLocalRuleAnalysis(
      rawText,
      "Completed via Layer 1 Local Rule Engine (deterministic zero-API fallback — add ADAPTION_API_KEY or GEMINI_API_KEY for full LLM extraction)."
    );
    return NextResponse.json(fallback);
  } catch {
    return NextResponse.json(
      { error: "Could not process the request. Please try again." },
      { status: 500 }
    );
  }
}
