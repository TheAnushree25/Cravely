"use client";

import { Suspense, useState } from "react";
import { queryString, useApi } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, LinkButton, Loaded, Loading, PageHead, Panel, Pill, Select, Table, useNote } from "@/components/console/kit";
import Categories from "@/components/admin/menu/Categories";
import ItemEditor from "@/components/admin/menu/ItemEditor";
import { Dish, useSearchBox, useView } from "@/components/admin/menu/view";
import { formatINR } from "@/lib/menu";

const SHOW = [["", "Everything"], ["live", "On the menu"], ["out", "Sold out"], ["hidden", "Hidden from guests"]];
const NO_FILTER = { q: "", category: "", show: "", veg: "", branchId: "", page: "" };
const COLUMNS = [
  { key: "name", label: "Item", cell: (i) => <Dish img={i.img} name={i.name} note={i.category} /> },
  { key: "state", label: "State", cell: (i) => <Pill tone={i.state.tone}>{i.state.label}</Pill> },
  { key: "price", label: "Price", end: true, cell: (i) => formatINR(i.price) },
];

function Filters({ view, go, outlets, open, onClose }) {
  const pick = (key) => ({ value: view[key], onChange: (e) => go({ [key]: e.target.value, page: "" }) });
  return (
    <Panel small open={open} onClose={onClose} title="More filters"
      footer={<><Button tone="plain" onClick={() => go({ show: "", veg: "", branchId: "", page: "" })}>Clear</Button><Button onClick={onClose}>Done</Button></>}>
      <div className="space-y-5">
        <Field label="Show"><Select {...pick("show")}>{SHOW.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
        <Field label="Veg or non-veg"><Select {...pick("veg")}><option value="">Both</option><option value="yes">Veg</option><option value="no">Non-veg</option></Select></Field>
        {outlets.length > 1 && (
          <Field label="Outlet"><Select {...pick("branchId")}><option value="">All outlets</option>{outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
        )}
      </div>
    </Panel>
  );
}

function Pages({ page, pages, total, go }) {
  if (pages < 2) return null;
  const to = (n) => () => go({ page: n }, "push", true);
  return (
    <nav aria-label="Pages" className="mt-5 flex items-center justify-between gap-4 text-sm text-muted">
      <span>Page {page} of {pages}, {total} items</span>
      <span className="flex gap-2">
        <Button tone="plain" disabled={page === 1} onClick={to(page - 1)}>Back</Button>
        <Button tone="plain" disabled={page === pages} onClick={to(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}

function Menu() {
  const [view, go] = useView([...Object.keys(NO_FILTER), "item"]);
  const { item, ...filters } = view;
  const search = useSearchBox(view.q, (q) => go({ q, page: "" }));
  const menu = useApi(`/api/admin/menu${queryString(filters)}`);
  const [panel, setPanel] = useState("");
  const [note, say] = useNote();
  const { categories = [], outlets = [], ai } = menu.data || {};
  const folded = ["show", "veg", "branchId"].filter((k) => view[k]).length;
  const outlet = outlets.find((o) => o.id === view.branchId);
  const close = () => go({ item: "" });

  return (
    <div>
      <PageHead title="Menu" note={outlet && `Prices at ${outlet.name}.`}>
        <Button tone="quiet" onClick={() => setPanel("categories")}>Categories</Button>
        <LinkButton tone="quiet" href="/admin/menu/import">Import</LinkButton>
        <Button onClick={() => go({ item: "new" }, "push")}>Add item</Button>
      </PageHead>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_13rem_auto]">
        <Input {...search} className="col-span-2 sm:col-span-1" aria-label="Find an item" placeholder="Find an item" />
        <Select aria-label="Category" value={view.category} onChange={(e) => go({ category: e.target.value, page: "" })}>
          <option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <Button tone="plain" onClick={() => setPanel("filters")}>{folded ? `More filters (${folded})` : "More filters"}</Button>
      </div>
      <Loaded of={menu}>{({ rows, page, pages, total }) => <>
        <Card flush>
          <Table label="Items on your menu" columns={COLUMNS} rows={rows} onOpen={(i) => go({ item: i.id }, "push")}
            empty={Object.values(filters).some(Boolean)
              ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={() => go(NO_FILTER)}>Clear the filters</Button>} />
              : <Empty title="Your menu is empty" action={<LinkButton tone="plain" href="/admin/menu/import">Import a menu</LinkButton>}>Add items one by one, or bring them all from a spreadsheet.</Empty>} />
        </Card>
        <Pages page={page} pages={pages} total={total} go={go} />
        {item && (
          <ItemEditor key={item} id={item} categoryId={view.category} branchId={view.branchId} categories={categories} outlets={outlets} ai={ai}
            onClose={close} onSaved={(text) => { close(); menu.reload(); say(text); }} />
        )}
      </>}</Loaded>
      <Filters view={view} go={go} outlets={outlets} open={panel === "filters"} onClose={() => setPanel("")} />
      <Categories list={categories} open={panel === "categories"} onClose={() => setPanel("")} onChanged={menu.reload} />
      {note}
    </div>
  );
}

export default function MenuPage() {
  return <Suspense fallback={<Loading />}><Menu /></Suspense>;
}
