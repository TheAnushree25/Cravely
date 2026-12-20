import { buttonClass } from "@/components/console/plain";
import { prisma } from "@/lib/db";
import { requirePlatform } from "@/modules/access/guard";
import { platformSettings } from "@/modules/platform/settings";
import { formatPaise } from "@/modules/shared/money";
import Files from "./Files";

export const dynamic = "force-dynamic";
// For people who were sent the link, so search engines leave it alone.
export const metadata = { title: "Cravely in ten minutes", robots: { index: false } };

const PROBLEM = [
  ["16 to 30%", "of every order goes to the delivery app."],
  ["0", "names or phone numbers of guests reach the café."],
  ["None", "of the points, offers and regulars belong to the café."],
];
const WHY_NOW = [
  ["Owners have had enough", "Restaurants are pushing back against commission in public, and the competition authority is looking into it."],
  ["Guests order on their own phone", "Scanning a code at the table and paying by UPI is an everyday habit by now."],
  ["AI became affordable", "Good suggestions and well-written offers now cost a café next to nothing."],
  ["A small team is enough", "One system can serve cafés all over the country."],
];
const PARTS = [
  ["Order at the table", "Guests scan a code, order and pay. There is nothing to install."],
  ["A menu that answers", "Guests say what they feel like and get a suggestion, with ingredients and allergens."],
  ["Points and rewards", "Every order earns points, and points bring people back."],
  ["Till and kitchen", "Bills with GST, kitchen tickets and the day close, all in one place."],
  ["Offers on WhatsApp", "Messages to the café's own guests, for those who said yes."],
  ["Clear numbers", "What sells, who comes back, and how each outlet is doing."],
];
const STEPS = [
  ["Set up", "We add the name, the colours, the menu and the tables."],
  ["Open", "The café gets its own address and codes for its tables."],
  ["Serve", "Orders arrive in the kitchen and at the till. The guests stay the café's own."],
  ["Grow", "Points and offers bring guests back."],
];
const MARKET = [
  ["₹11.7 lakh crore", "of food ordered online in India in 2030, up from ₹2.7 lakh crore in 2024."],
  ["₹7,050 crore", "spent on restaurant software in India in 2030, up from ₹2,100 crore in 2024."],
  ["₹18 to 54 crore", "a year for us within five years, from 2,000 to 6,000 outlets."],
];
const OTHERS = [
  ["Delivery apps", "Zomato, Swiggy", "They take 16 to 30% and keep the guest. With us the café pays a flat fee and keeps both."],
  ["Till software", "Petpooja, Posist, UrbanPiper", "Strong at billing and at collecting delivery orders. The guest still has no app from the café."],
  ["Ordering at the table", "fudr, Olo, Toast", "They prove that cafés want this. We join the table, the till and the guest's points, and we do it for India."],
];
const GROWTH = [
  "We start with coffee chains of 3 to 50 outlets, where the same guests come back every week.",
  "The founders win the first 100 cafés themselves, in two or three cities.",
  "Then roasters, payment companies and owners who already use it bring the next ones.",
];
const TODAY = [
  "The product is built and running: guest app, till, kitchen, loyalty, offers and both consoles.",
  "The first partner cafés are being set up, to prove what it earns them.",
  "Revenue is only starting. The money is for selling, not for building.",
];
const PLAN = [["Paying outlets", "100", "600", "2,000"], ["Income a month", "₹7.5 lakh", "₹50 lakh", "₹1.8 crore"], ["Income a year", "₹0.9 crore", "₹6 crore", "₹22 crore"]];
const MONEY = [["40%", "selling"], ["30%", "the product"], ["20%", "setting cafés up"], ["10%", "servers"]];

const Slide = ({ title, children }) => (
  <section className="break-inside-avoid py-16 sm:py-24">
    <h2 className="max-w-3xl text-[2.1rem] font-medium leading-[1.08] sm:text-5xl">{title}</h2>
    <div className="mt-10 sm:mt-14">{children}</div>
  </section>
);
const Facts = ({ items }) => (
  <dl className="grid gap-10 sm:grid-cols-3">
    {items.map(([value, text]) => (
      <div key={value} className="flex flex-col-reverse justify-end gap-3"><dt className="max-w-xs text-muted">{text}</dt><dd className="font-serif text-4xl font-medium leading-none text-brand sm:text-[2.75rem]">{value}</dd></div>
    ))}
  </dl>
);
const Sheets = ({ items, wide }) => (
  <ul className={`grid gap-5 sm:grid-cols-2 ${wide ? "" : "lg:grid-cols-3"}`}>
    {items.map(([name, text]) => <li key={name} className="sheet p-7"><h3 className="font-serif text-xl font-medium">{name}</h3><p className="mt-2 text-muted">{text}</p></li>)}
  </ul>
);
const Lines = ({ items }) => <ul className="max-w-4xl divide-y divide-line">{items.map((text) => <li key={text} className="py-5 font-serif text-xl leading-snug first:pt-0 sm:text-2xl">{text}</li>)}</ul>;

export default async function PitchPage() {
  const [team, { support }, pdf, plans] = await Promise.all([
    requirePlatform("settings").catch(() => null),
    platformSettings(),
    prisma.pitchDeck.count({ where: { kind: "pdf" } }),
    prisma.plan.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { price: "asc" }], select: { code: true, name: true, price: true, pricePaise: true, blurb: true } }),
  ]);
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex min-h-24 items-center justify-between gap-4">
        <img src="/brand/cravely-lockup.svg" alt="Cravely" className="h-8 w-auto" />
        {team && <div className="print:hidden"><Files /></div>}
      </header>

      <main>
        <section className="grid items-center gap-10 pb-16 pt-4 sm:pb-24 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div>
            <h1 className="text-5xl font-medium leading-[1.02] sm:text-7xl">Your café. Your guests. No commission.</h1>
            <p className="mt-6 max-w-lg text-lg text-muted">Cravely gives every café an ordering app under its own name, for a flat monthly fee.</p>
            <div className="mt-8 print:hidden">
              {pdf ? <a href="/api/pitch/download" className={buttonClass()}>Download as PDF</a>
                : support.email && <a href={`mailto:${support.email}`} className={buttonClass()}>Write to us</a>}
            </div>
          </div>
          <img src="/img/shoku-hero-cafe.webp" alt="A guest ordering on her phone at a café table" className="aspect-[4/5] w-full rounded-[2rem] object-cover" />
        </section>

        <Slide title="Cafés pay for every order and never meet the guest"><Facts items={PROBLEM} /></Slide>
        <Slide title="Four things changed at once"><Sheets items={WHY_NOW} wide /></Slide>

        <section className="grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-2 lg:gap-16">
          <img src="/img/shoku-flatlay.webp" alt="A phone beside a cup of matcha and a croissant" loading="lazy" className="aspect-[4/5] w-full rounded-[2rem] object-cover" />
          <div>
            <h2 className="text-[2.1rem] font-medium leading-[1.08] sm:text-5xl">An app that belongs to the café</h2>
            <p className="mt-6 text-lg text-muted">Its own name, its own colours, its own address. The café keeps the whole order, and it knows who its guests are.</p>
            <p className="mt-4 text-lg text-muted">We are not another marketplace. We are the tools a café needs to do without one.</p>
          </div>
        </section>

        <Slide title="Everything a café needs, in one place"><Sheets items={PARTS} /></Slide>
        <Slide title="Open within days">
          <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([name, text], i) => (
              <li key={name} className="border-t border-ink/15 pt-5"><span className="font-serif text-3xl text-brand">{i + 1}</span><h3 className="mt-3 font-serif text-xl font-medium">{name}</h3><p className="mt-1.5 text-muted">{text}</p></li>
            ))}
          </ol>
        </Slide>

        {plans.length > 0 && (
          <Slide title="One flat price, whatever the café sells">
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => (
                <li key={p.code} className="sheet p-7">
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="mt-4 font-serif text-4xl font-medium leading-none">{formatPaise(p.pricePaise ?? p.price * 100)}</p>
                  <p className="mt-2 text-sm text-muted">a month, before GST</p>
                  {p.blurb && <p className="mt-5 text-muted">{p.blurb}</p>}
                </li>
              ))}
            </ul>
          </Slide>
        )}

        <Slide title="A large market that is still growing">
          <Facts items={MARKET} />
          <p className="mt-10 text-sm text-muted">The first two are estimates from industry reports. The last one is our own, at ₹7,500 a month for each outlet.</p>
        </Slide>
        <Slide title="What others do, and what we do">
          <dl className="divide-y divide-line">
            {OTHERS.map(([name, who, text]) => (
              <div key={name} className="grid gap-x-10 gap-y-2 py-6 first:pt-0 sm:grid-cols-[17rem_1fr]">
                <dt className="font-serif text-xl font-medium">{name}<span className="mt-1 block font-sans text-sm font-normal text-muted">{who}</span></dt><dd className="max-w-2xl text-lg text-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </Slide>

        <img src="/img/shoku-cafe-real.webp" alt="Guests at their tables in a quiet café" loading="lazy" className="aspect-[16/10] w-full rounded-[2rem] object-cover sm:aspect-[16/7]" />
        <Slide title="Where we are today"><Lines items={TODAY} /></Slide>
        <Slide title="How we grow"><Lines items={GROWTH} /></Slide>

        <Slide title="The next three years">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left">
              <thead><tr className="text-sm text-muted"><th className="pb-4 font-medium"><span className="sr-only">What</span></th>{[1, 2, 3].map((n) => <th key={n} scope="col" className="pb-4 text-right font-medium">Year {n}</th>)}</tr></thead>
              <tbody>
                {PLAN.map(([what, ...years]) => (
                  <tr key={what} className="border-t border-line">
                    <th scope="row" className="py-5 pr-4 font-medium">{what}</th>
                    {years.map((v) => <td key={v} className="whitespace-nowrap py-5 pl-4 text-right font-serif text-xl tabular-nums sm:text-2xl">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-6 text-sm text-muted">A plan to talk about, not a promise.</p>
        </Slide>

        <section className="my-10 break-inside-avoid rounded-[2rem] bg-brand-dark px-7 py-12 text-white sm:px-14 sm:py-20">
          <h2 className="max-w-3xl text-[2.1rem] font-medium leading-[1.08] sm:text-5xl">We are raising ₹2 to 4 crore</h2>
          <p className="mt-6 max-w-2xl text-lg text-white/75">It takes us to 100 paying outlets and 5 to 10 chains within 12 to 18 months.</p>
          <dl className="mt-12 grid grid-cols-2 gap-8 sm:grid-cols-4">
            {MONEY.map(([share, what]) => <div key={what} className="flex flex-col-reverse justify-end gap-2"><dt className="text-white/75">{what}</dt><dd className="font-serif text-4xl leading-none text-accent">{share}</dd></div>)}
          </dl>
          {(support.email || support.phone) && (
            <p className="mt-12 flex flex-wrap gap-x-8 gap-y-2 border-t border-white/15 pt-8 text-lg font-semibold">
              {support.email && <a href={`mailto:${support.email}`} className="underline-offset-4 hover:underline">{support.email}</a>}
              {support.phone && <a href={`tel:${support.phone.replace(/[^\d+]/g, "")}`} className="underline-offset-4 hover:underline">{support.phone}</a>}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
