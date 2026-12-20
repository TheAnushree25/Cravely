import Link from "next/link";
import Icon from "@/components/console/Icon";

// One line of a list that leads somewhere.
export default function RowLink({ href, note, children }) {
  return (
    <Link href={href} className="flex min-h-16 items-center justify-between gap-4 py-3 text-[15px]">
      <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block font-semibold">{children}</span>{note && <span className="block text-[13px] text-muted">{note}</span>}</span>
      <Icon name="down" className="-rotate-90 text-muted" />
    </Link>
  );
}
