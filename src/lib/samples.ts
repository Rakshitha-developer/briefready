export interface SampleRequest {
  id: string;
  label: string;
  tag: string;
  text: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: "vague-one-liner",
    label: "1-Line Vague Chat",
    tag: "High Risk",
    text: "Hey! Can you build a modern, simple website for my bakery quickly? Budget is flexible, maybe add a blog too. Just do what you think is best!",
  },
  {
    id: "rambling-email",
    label: "Rambling Email",
    tag: "Mixed Scope",
    text: "Hi there, we need a clean website redesign for our dental clinic ASAP. We definitely need 4 pages (Home, Services, About, Contact) and a WhatsApp booking button plus a contact form. Our budget is around ₹30,000. We already have our logo and clinic photos ready, though we haven't written the service descriptions yet. We want it to feel premium, something like Apple, and maybe add a patient portal later.",
  },
  {
    id: "conflicting-dates",
    label: "Conflicting Dates",
    tag: "Edge Case",
    text: "Need a simple landing page with Stripe checkout and user login by January 10 for our product launch—actually wait, end of January is probably fine if we also include an admin panel. Target audience is everyone. Please send a quote fast!",
  },
  {
    id: "well-defined",
    label: "Clear Brief",
    tag: "Ready to Quote",
    text: "We need a 5-page marketing website built in Next.js and deployed on Vercel by February 15, 2027. Pages: Home, Product, Pricing, Case Studies, and Contact (with a lead form). Our team will provide all copy, brand guidelines, and product screenshots by January 20. Budget is $2,500 fixed with 2 rounds of revisions included. Final sign-off will be given by our founder, Priya. Blog setup and CRM integration are out of scope for Phase 1.",
  },
];
