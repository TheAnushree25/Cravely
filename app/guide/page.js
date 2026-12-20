import Documents, { platformOnly } from "./Documents";

export const dynamic = "force-dynamic";
export const metadata = { title: "Guide | Cravely", robots: { index: false } };

const DOCS = [
  { id: "using", title: "Using Cravely", about: "Every screen explained, for cafés, their teams and us.", file: "user-guide.md" },
  { id: "demo", title: "Showing it to a café", about: "What to open, in which order, and what to say.", file: "demo-playbook.md" },
  { id: "developers", title: "For developers", about: "How the system is built, run and changed.", file: "developer-guide.md" },
];

export default async function GuidePage({ searchParams }) {
  await platformOnly();
  return <Documents title="Guide" note="How everything works." home="/guide" picture="/img/shoku-flatlay.webp" docs={DOCS} open={(await searchParams).doc} />;
}
