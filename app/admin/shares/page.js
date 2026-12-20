"use client";

import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, buttonClass, Card, Empty, Field, Input, Loaded, Loading, PageHead, Panel, Person, Problem, Table, Tabs, useNote } from "@/components/console/kit";
import { ago, stamp } from "@/modules/shared/time";
import { useAddress } from "../analytics/parts";
import { Pages } from "../customers/parts";

const EMPTY = {
  pending: ["Nothing waiting", "When a guest shares a post about your café, it waits here for your yes."],
  approved: ["Nothing approved yet", "Posts you said yes to are kept here."],
  rejected: ["Nothing declined", "Posts you said no to are kept here."],
};

function Post({ post, reward, onClose, onDone }) {
  const [declining, setDeclining] = useState(false), [reason, setReason] = useState("");
  const act = useAction(), waiting = post?.status === "pending";
  const decide = (action) => act.run(async () => {
    const { points } = await send("/api/admin/social-posts", { method: "PATCH", body: { id: post.id, action, reason: action === "decline" ? reason : "" } });
    onDone(action === "approve" ? `Approved. ${post.name} got ${points} points.` : "Declined");
  });
  return (
    <Panel open={!!post} onClose={onClose} title={post?.name || ""} note={post && `Sent ${stamp(post.sentAt)}`}
      footer={waiting && (declining
        ? <><Button tone="plain" disabled={act.busy} onClick={() => setDeclining(false)}>Back</Button><Button tone="danger" type="submit" form="decline" busy={act.busy}>Decline</Button></>
        : <><Button tone="plain" disabled={act.busy} onClick={() => setDeclining(true)}>Decline</Button><Button busy={act.busy} onClick={() => decide("approve")}>Approve, +{reward} points</Button></>)}>
      {post && (
        <div className="space-y-6">
          <div>
            <p className="font-serif text-xl">{post.site}</p>
            {post.note && <p className="mt-2 whitespace-pre-line text-sm">{post.note}</p>}
            {post.url
              ? <a href={post.url} target="_blank" rel="noopener noreferrer nofollow" className={`${buttonClass("plain")} mt-4`}>Open the post</a>
              : <p className="mt-2 text-sm text-muted">The link doesn&apos;t work.</p>}
          </div>
          {!waiting && (
            <p className="text-sm text-muted">
              {[post.status === "approved" ? `Approved, ${post.points} points` : "Declined", post.by && `by ${post.by}`, post.decidedAt && `on ${stamp(post.decidedAt)}`].filter(Boolean).join(" ")}
              {post.reason && <span className="mt-1 block">Reason: {post.reason}</span>}
            </p>
          )}
          {declining && (
            <form id="decline" onSubmit={(e) => { e.preventDefault(); decide("decline"); }}>
              <Field label="Reason" hint="The guest sees it."><Input autoFocus required minLength={3} maxLength={200} placeholder="The post isn't public" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            </form>
          )}
          <Problem error={act.error} />
        </div>
      )}
    </Panel>
  );
}

function Shares() {
  const [fields, set] = useAddress(), [post, setPost] = useState(null);
  const [note, say] = useNote();
  const status = Object.hasOwn(EMPTY, fields.status || "") ? fields.status : "pending";
  const shares = useApi(`/api/admin/social-posts${queryString({ status, page: fields.page })}`), { data } = shares;
  return (
    <>
      <PageHead title="Shared posts" note={data && !data.on ? "Points for posts are switched off in Settings." : "Guests earn points when they post about you."} />
      <div className="space-y-5">
        <Tabs label="Show" value={status} onChange={(s) => set({ status: s, page: "" })}
          items={[{ id: "pending", label: "Waiting", count: data?.counts.pending }, { id: "approved", label: "Approved" }, { id: "rejected", label: "Declined" }]} />
        <Loaded of={shares}>
          {(d) => (
            <>
              <Card flush>
                <Table label="Shared posts" rows={d.rows} onOpen={setPost} empty={<Empty title={EMPTY[d.status][0]}>{EMPTY[d.status][1]}</Empty>}
                  columns={[
                    { key: "name", label: "Guest", cell: (r) => <Person name={r.name} note={r.site} /> },
                    { key: "note", label: d.status === "rejected" ? "Reason" : "Note", className: "max-w-md", cell: (r) => <span className="line-clamp-2 text-muted">{d.status === "rejected" ? r.reason : r.note}</span> },
                    ...(d.status === "approved" ? [{ key: "points", label: "Points", cell: (r) => `+${r.points} points` }] : []),
                    { key: "at", label: d.status === "pending" ? "Sent" : "Decided", end: true, cell: (r) => <span className="text-[13px] text-muted">{ago(r.decidedAt || r.sentAt)}</span> },
                  ]} />
              </Card>
              <Pages {...d} onChange={(page) => set({ page })} />
              <Post key={post?.id || "none"} post={post} reward={d.reward} onClose={() => setPost(null)} onDone={(words) => { setPost(null); say(words); shares.reload(); }} />
            </>
          )}
        </Loaded>
      </div>
      {note}
    </>
  );
}

export default function SharesPage() {
  return <Suspense fallback={<Loading />}><Shares /></Suspense>;
}
