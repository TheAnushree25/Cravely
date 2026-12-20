import { ItemRow } from "@/components/ProductCard";

// Other things to have, always from the same outlet's menu and free to order right now.
export default function Alternatives({ title, items, notes = {} }) {
  if (!items.length) return null;
  return (
    <section>
      <h2 className="text-xl font-medium">{title}</h2>
      <ul className="mt-1 divide-y divide-line/60">{items.map((i) => <ItemRow key={i.id} item={i} note={notes[i.id]} />)}</ul>
    </section>
  );
}
