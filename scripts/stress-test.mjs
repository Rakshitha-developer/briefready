const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

const CASES = [
  { name: "1. Empty input (reject cleanly)", text: "   ", expectReject: true },
  { name: "2. Ultra-vague 4-word chat", text: "Need nice website fast" },
  { name: "3. Messy Chennai coffee WhatsApp", text: "Hey bro, I'm launching a homemade filter coffee brand in Chennai next month. Need a logo, Instagram launch kit, and maybe packaging labels if it fits our budget. Want it to look traditional yet trendy, nice and clean. Finish quickly before Pongal, keep it affordable." },
  { name: "4. Scope-trap bakery contradiction", text: "We just need a super simple 1-page website for our bakery. Nothing complicated—menu, online ordering with UPI & Razorpay, customer login, admin dashboard, and a blog. Budget strictly ₹15,000, live in 4 days. No domain or photos yet, use whatever looks good." },
  { name: "5. Clean video-editing brief", text: "Need 6 Instagram Reels (30-45s each, 9:16 vertical, 1080p) edited from product shoot footage. Font Montserrat, color #0F766E. Raw clips in Google Drive ready today. Delivery by January 18, 2027. Rate ₹12,000 total, 1 round of edits. English captions." },
  { name: "6. Emoji & casual DM", text: "yo!! 🔥 need a portfolio site for my photography biz asap 📸✨ maybe 3-4 pages?? budget flexible-ish, make it pop like luxury magazines pls 🙌" },
];

function collectQuotes(obj, out = []) {
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" && /quote/i.test(k) && v.trim().length > 0) out.push(v.trim());
    else if (typeof v === "object") collectQuotes(v, out);
  }
  return out;
}

const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
let passed = 0;

console.log(`\nRunning BriefReady Stress Test against ${BASE_URL}/api/analyze ...\n`);

for (const c of CASES) {
  const start = Date.now();
  const res = await fetch(`${BASE_URL}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rawRequest: c.text, clientRequest: c.text, requestText: c.text, request: c.text, message: c.text, text: c.text, rawText: c.text, input: c.text }),
  });
  const ms = Date.now() - start;

  if (c.expectReject) {
    const ok = res.status >= 400 && res.status < 500;
    if (ok) passed++;
    console.log(`${ok ? "PASS" : "FAIL"} | ${c.name} | HTTP ${res.status} | ${ms}ms`);
    continue;
  }

  const data = await res.json();
  const quotes = collectQuotes(data);
  const src = norm(c.text);
  const verified = quotes.filter((q) => src.includes(norm(q))).length;
  const engine = data.engine || data.meta?.engine || "unknown";
  const ok = res.ok && verified === quotes.length;
  if (ok) passed++;
  console.log(`${ok ? "PASS" : "FAIL"} | ${c.name} | HTTP ${res.status} | ${engine} | Quotes: ${verified}/${quotes.length} verbatim | ${ms}ms${!res.ok && data.error ? " | " + data.error : ""}`);
}

console.log(`\nResult: ${passed}/${CASES.length} stress tests passed.\n`);
