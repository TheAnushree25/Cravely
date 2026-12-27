// Looks shared by server and client pages.
export const inputClass =
  "w-full min-h-11 rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-normal text-ink outline-none transition duration-150 placeholder:text-muted/70 hover:border-ink/25 focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:bg-canvas disabled:text-muted";

const TONES = {
  main: "table-primary shadow-[inset_0_1px_0_rgb(255_255_255/.14),0_8px_18px_-10px_rgb(var(--brand)/.75)]",
  plain: "border border-line bg-white text-ink hover:border-ink/25",
  quiet: "text-brand-dark hover:bg-brand-tint",
  danger: "border border-error/30 bg-white text-error hover:bg-error-tint",
};
export const buttonClass = (tone = "main", small = false) =>
  `btn inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-bold transition duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:active:scale-100 disabled:opacity-50 ${small ? "min-h-9 px-3" : "min-h-11 px-4"} ${TONES[tone]}`;
