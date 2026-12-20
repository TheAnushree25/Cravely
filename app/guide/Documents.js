import fs from "fs/promises";
import path from "path";
import { marked } from "marked";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/console/kit";
import { safeMarkdownHtml } from "@/lib/sanitize";
import { requirePlatform } from "@/modules/access/guard";
import { AppError } from "@/modules/shared/errors";
import styles from "./prose.module.css";

// Pages we only show to ourselves: the guide and the research.
export async function platformOnly(area) {
  try { await requirePlatform(area); } catch (e) {
    if (!(e instanceof AppError)) throw e;
    redirect(e.status === 401 ? "/super/login" : "/super");
  }
}

// The files in content/ were written under an earlier name. Addresses and sign-ins in them
// (lower case) are real, so those stay.
const renamed = (md) => md.replace(/\]\(#[^)]*\)/g, (link) => link.replaceAll("shoku", "cravely")).replace(/\bShoku\b/g, "Cravely");

// The ids that the lists of contents link to, made the way GitHub makes them.
const anchor = (heading) => heading.replace(/<[^>]+>|&#?\w+;/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");

// The first heading is left out, because the page already has its own title.
const toHtml = (md) => safeMarkdownHtml(marked.parse(renamed(md).replace(/^\s*# .*\n/, ""), { gfm: true }))
  .replace(/<h([2-4])>(.*?)<\/h\1>/g, (_, level, inside) => `<h${level} id="${anchor(inside)}">${inside}</h${level}>`);

const read = (doc) => doc.text ?? fs.readFile(path.join(process.cwd(), "content", doc.file), "utf8").catch(() => null);

// A shelf of documents, and the one that is being read.
// docs = [{ id, title, about, file or text }], `home` is the address of the shelf.
export default async function Documents({ title, note, home, picture, docs, open }) {
  const doc = docs.find((d) => d.id === open);
  if (!doc) {
    return (
      <>
        <PageHead title={title} note={note} />
        <div className="sheet grid overflow-hidden lg:grid-cols-[1fr_22rem]">
          <ul className="divide-y divide-line/60">
            {docs.map((d) => (
              <li key={d.id}>
                <Link href={`${home}?doc=${d.id}`} className="block px-6 py-5 transition-colors hover:bg-canvas/70 sm:px-8">
                  <span className="block font-serif text-xl font-medium">{d.title}</span><span className="mt-0.5 block text-sm text-muted">{d.about}</span>
                </Link>
              </li>
            ))}
          </ul>
          <img src={picture} alt="" className="hidden h-full max-h-[46rem] w-full object-cover lg:block" />
        </div>
      </>
    );
  }
  const md = await read(doc);
  return (
    <>
      <PageHead title={doc.title} note={doc.about} back={{ href: home, label: title }} />
      <div className="sheet px-6 py-8 sm:px-12 sm:py-12">
        {md ? <article className={styles.prose} dangerouslySetInnerHTML={{ __html: toHtml(md) }} /> : <p className="text-sm text-muted">This page could not be read. Ask a developer to check the content folder.</p>}
      </div>
    </>
  );
}
