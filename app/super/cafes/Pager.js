import { Button } from "@/components/console/kit";

// The pages of a list. Nothing when everything fits on one.
export default function Pager({ page, pages, onPage }) {
  if (pages < 2) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-end gap-3 text-sm text-muted">
      <span>Page {page} of {pages}</span>
      <Button tone="plain" small disabled={page <= 1} onClick={() => onPage(page - 1)}>Back</Button>
      <Button tone="plain" small disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}
