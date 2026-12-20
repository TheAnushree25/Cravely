"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { queryString, useSettled } from "@/components/console/api";
import { Photo } from "@/components/console/kit";
import { cleanAddress } from "@/modules/menu/rules";

// What the menu screens have in common.

// The filters of a list live in the address: `go({ show: "out" })` changes one of them.
export function useView(keys) {
  const params = useSearchParams(), router = useRouter(), path = usePathname();
  const view = Object.fromEntries(keys.map((k) => [k, params.get(k) || ""]));
  return [view, (next, how = "replace", scroll = false) => router[how](`${path}${queryString({ ...view, ...next })}`, { scroll })];
}

// A search box for `words` from the address. It follows a link from somewhere else, but never
// changes what somebody is typing right now.
export function useSearchBox(words, onChange) {
  const id = useId();
  const [typed, setTyped] = useState(words);
  const settled = useSettled(typed.trim());
  useEffect(() => { if (settled !== words) onChange(settled); }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (document.activeElement?.id !== id) setTyped(words); }, [id, words]);
  return { id, type: "search", value: typed, maxLength: 80, onChange: (e) => setTyped(e.target.value) };
}

// Says what is wrong with a typed picture address, also when the picture doesn't load.
export function usePictureProblem(address) {
  const src = useSettled(address.trim(), 400);
  const [gone, setGone] = useState("");
  useEffect(() => {
    if (!cleanAddress(src)) return undefined;
    const picture = new Image();
    picture.onerror = () => setGone(src);
    picture.onload = () => setGone("");
    picture.src = src;
    return () => { picture.onerror = picture.onload = null; };
  }, [src]);
  if (!src) return "";
  if (!cleanAddress(src)) return "Use an address that starts with https://.";
  return gone === src ? "This picture can't be shown. Check the address." : "";
}

// Stock photos come in any size, and a list of small squares doesn't need the big ones.
export const small = (src) => src.replace(/^(https:\/\/images\.unsplash\.com\/[^#]*[?&]w=)\d+/, (_, address) => `${address}160`);

// How an item looks in every list: its photo, its name and one quiet line.
export const Dish = ({ img, name, note }) => (
  <span className="flex items-center gap-3.5">
    <Photo src={small(img)} />
    <span className="min-w-0"><span className="block">{name}</span><span className="block text-[13px] font-normal text-muted">{note}</span></span>
  </span>
);
