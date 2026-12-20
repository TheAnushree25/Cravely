import EnquiryForm from "@/components/EnquiryForm";
import { buttonClass } from "@/components/console/plain";
import { prisma } from "@/lib/db";
import { formatPaise } from "@/modules/shared/money";

// The front page for café owners, at the platform's own address. A café's address opens its menu.
export const dynamic = "force-dynamic";

const STEPS = [
  { title: "Guests order from the table", text: "They scan the code, pick from your menu and pay by phone. There is no app to install.", picture: "menu", alt: "The menu of a café on a phone", phone: true },
  { title: "The kitchen sees it at once", text: "Every ticket shows up on the kitchen screen with a timer. When it's ready, the guest's phone says so.", picture: "kitchen", alt: "The kitchen screen with new, started and ready orders" },
  { title: "The counter bills in two taps", text: "GST bills, cash, UPI and card, shifts and the day's closing. The drawer is counted against the bills.", picture: "till", alt: "The till with a bill being made" },
  { title: "You see the whole day", text: "Sales by the hour, best sellers, every outlet side by side. From your phone, wherever you are.", picture: "over", alt: "The overview with today's sales" },
];
const MORE = [
  ["Points and rewards", "Every order earns points, and points bring guests back."],
  ["Offers on WhatsApp", "Write one message and send it to your regulars."],
  ["Sold out in one tap", "Switch an item off and nobody can order it, at the table or at the till."],
  ["A team with limits", "Cashiers bill, managers approve, and you see who did what."],
];

const Heading = ({ children }) => <h2 className="max-w-2xl text-[2.1rem] font-medium leading-[1.08] sm:text-5xl">{children}</h2>;

export default async function HomePage() {
  const plans = await prisma.plan.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { price: "asc" }] });
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex min-h-24 items-center justify-between gap-4">
        <img src="/brand/cravely-lockup.svg" alt="Cravely" className="h-8 w-auto" />
        <nav className="flex items-center gap-2 sm:gap-4">
          {!!plans.length && <a href="#prices" className="hidden min-h-11 items-center px-2 text-sm font-semibold sm:flex">Prices</a>}
          <a href="/admin/login" className={buttonClass("plain")}>Sign in</a>
        </nav>
      </header>

      <main>
        <section className="grid items-center gap-10 pb-20 pt-4 sm:pb-28 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div>
            <h1 className="text-5xl font-medium leading-[1.02] sm:text-7xl">Run your whole café from one place.</h1>
            <p className="mt-6 max-w-lg text-lg text-muted">Table orders, kitchen, till, points and offers, under your own name. One monthly fee and no commission.</p>
            <a href="#demo" className={`${buttonClass()} mt-8`}>Get a live demo</a>
          </div>
          <img src="/img/shoku-hero-cafe.webp" alt="A guest ordering on her phone at a café table" className="aspect-[4/5] w-full rounded-[2rem] object-cover" />
        </section>

        {STEPS.map(({ title, text, picture, alt, phone }, i) => (
          <section key={title} className={`grid items-center gap-8 py-14 sm:py-20 lg:gap-16 ${i % 2 ? "lg:grid-cols-[1.5fr_1fr]" : "lg:grid-cols-[1fr_1.5fr]"}`}>
            <div className={i % 2 ? "lg:order-2" : ""}>
              <h2 className="text-[2rem] font-medium leading-[1.1] sm:text-[2.6rem]">{title}</h2>
              <p className="mt-4 max-w-md text-lg text-muted">{text}</p>
            </div>
            {phone
              ? <div className="mx-auto w-64 rounded-[2.6rem] bg-ink p-2.5 shadow-pop sm:w-72"><img src={`/img/app-${picture}.webp`} alt={alt} loading="lazy" className="rounded-[2rem]" /></div>
              : <img src={`/img/app-${picture}.webp`} alt={alt} loading="lazy" className="sheet w-full overflow-hidden" />}
          </section>
        ))}

        <section className="py-16 sm:py-24">
          <Heading>And everything around it</Heading>
          <dl className="mt-10 grid gap-x-12 gap-y-8 sm:grid-cols-2">
            {MORE.map(([name, text]) => <div key={name} className="border-t border-line pt-5"><dt className="font-serif text-2xl">{name}</dt><dd className="mt-1.5 text-muted">{text}</dd></div>)}
          </dl>
        </section>

        {!!plans.length && (
          <section id="prices" className="scroll-mt-6 py-16 sm:py-24">
            <Heading>One fee a month. Every rupee of every order is yours.</Heading>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {plans.map((plan) => (
                <div key={plan.code} className="sheet p-7">
                  <h3 className="text-xl font-medium">{plan.name}</h3>
                  <p className="mt-3 font-serif text-4xl">{formatPaise(plan.pricePaise ?? plan.price * 100)}</p>
                  <p className="text-sm text-muted">a month, before GST</p>
                  {plan.blurb && <p className="mt-4 text-sm">{plan.blurb}</p>}
                  <p className="mt-4 text-sm text-muted">{plan.maxBranches ? `${plan.maxBranches} ${plan.maxBranches === 1 ? "outlet" : "outlets"}` : "Any number of outlets"}, {plan.maxStaff ? `${plan.maxStaff} people` : "any number of people"} in the team</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="demo" className="my-10 grid scroll-mt-6 gap-10 rounded-[2rem] bg-brand-dark p-6 text-white sm:p-12 lg:grid-cols-[1fr_1.2fr] lg:gap-14">
          <div className="pt-2">
            <h2 className="text-[2.1rem] font-medium leading-[1.08] text-white sm:text-5xl">See it with your own menu.</h2>
            <p className="mt-5 max-w-sm text-white/80">Tell us about your café and we&apos;ll show it to you in your colours.</p>
          </div>
          <EnquiryForm />
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-4 py-10 text-sm text-muted">
        <img src="/brand/cravely-wordmark.svg" alt="Cravely" className="h-5 w-auto" />
        <a href="/find-cafe" className="underline underline-offset-4">Looking for your café?</a>
      </footer>
    </div>
  );
}
