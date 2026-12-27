// One set of line icons, drawn on a 24-pixel grid. Decorative: the words next to an icon
// carry the meaning, so screen readers skip it.
const PATHS = {
  home: "M4 11.5 12 4l8 7.5M6 10v9.5h12V10M10 19.5V14h4v5.5",
  till: "M4 4.5h16v10H4zM8 19.5h8M12 14.5v5M8 8h4M8 11h2M15.5 8v3.5",
  orders: "M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  list: "M8.5 6h11M8.5 12h11M8.5 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  kitchen: "M7 13.5a4 4 0 1 1 1.2-7.8 4 4 0 0 1 7.6 0A4 4 0 1 1 17 13.5V20H7zM7 16.5h10",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 7.5V12l3 2",
  cash: "M3.5 6.5h17v11h-17zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6.5 9.5h.01M17.5 14.5h.01",
  menu: "M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2zM12 6.5v13",
  switch: "M8 7.5h8a4.5 4.5 0 0 1 0 9H8a4.5 4.5 0 0 1 0-9M16 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM20 14v.01M14 20v-.01",
  people: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 19.5c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .7 3.5 2.3 3.5 5",
  star: "m12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z",
  gift: "M4 9.5h16v3.5H4zM5.5 13v7h13v-7M12 9.5V20M12 9.5C9 9.5 7 8 7.5 6S11 4.5 12 9.5c1-5 4-5.5 4.5-3.5S15 9.5 12 9.5",
  tag: "M4 4.5h7.5L20 13l-7 7-8.5-8.5zM8 8.5h.01",
  send: "M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  picture: "M4 5h16v14H4zM4 16l4.5-4.5L13 16l2.5-2.5L20 18M15.5 8.5h.01",
  chart: "M4.5 4v15.5H20M8.5 16v-4M12.5 16V8M16.5 16v-6",
  compare: "M9 4H4.5v16H9zM19.5 9H15v11h4.5zM9 12h6",
  store: "M4.5 10v10h15V10M3.5 9 5 4h14l1.5 5c0 1.5-1.2 2.5-2.8 2.5S14.8 10.5 14.8 9c0 1.5-1.2 2.5-2.8 2.5S9.2 10.5 9.2 9c0 1.5-1.2 2.5-2.8 2.5S3.5 10.5 3.5 9M10 20v-5h4v5",
  team: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M5 20c0-4 3-6 7-6s7 2 7 6",
  history: "M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4l3 2",
  palette: "M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.5-2-.7-1.4.2-3 2-3h2c2 0 3-1.5 3-3.5 0-4.7-3.8-8.5-8.5-8.5M8 10h.01M11 7.5h.01M15 8h.01M7.5 14h.01",
  settings: "M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h9M17 17h3M15 15v4",
  receipt: "M5 3.5h14v17l-2.3-1.5-2.3 1.5-2.4-1.5-2.4 1.5L7.3 19 5 20.5zM9 8h6M9 11.5h6M9 15h3",
  card: "M3.5 6h17v12.5h-17zM3.5 10.5h17M7 15h3",
  help: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M9.7 9.5c.2-2.7 4.7-2.7 4.7 0 0 1.7-2.4 1.8-2.4 3.7M12 16.5h.01",
  book: "M6 4h13v16H6a1.5 1.5 0 0 1 0-3h13M6 4v13.5M10 8h5",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4.5 4.5",
  inbox: "M4 13.5 6.5 5h11l2.5 8.5V19H4zM4 13.5h4.5l1.5 2.5h4l1.5-2.5H20",
  pulse: "M3.5 12.5H8l2.5-7 3.5 13 2.5-6h4",
  megaphone: "M4 10v4h3.5L17 18.5v-13L7.5 10zM8 14l1.5 5.5H12L11 15.5M20 10.5v3",
  out: "M10 4.5H5v15h5M14.5 8l4 4-4 4M18.5 12H9",
  shop: "M5.5 8.5h13l1 12h-15zM9 11V7a3 3 0 0 1 6 0v4",
  cup: "M5 9h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 6.5c0-1.5 1-1.5 1-3M12 6.5c0-1.5 1-1.5 1-3",
  close: "M6 6l12 12M18 6 6 18",
  bars: "M4 7h16M4 12h16M4 17h16",
  up: "m6 14.5 6-6 6 6",
  down: "m6 9.5 6 6 6-6",
  edit: "M4.5 19.5 5.5 15 15.5 5l3.5 3.5L9 18.5zM13.5 7l3.5 3.5",
  trash: "M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v5.5M13.5 10.5v5.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  print: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z",
  phone: "M7 4h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3c0 1-1 2-2 2C10.5 18.5 5 13 5 6c0-1 1-2 2-2",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  bell: "M6.5 16.5v-5.5a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14zM10 20.5a2.2 2.2 0 0 0 4 0",
  grid: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
};

export default function Icon({ name, size = 20, className = "" }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      <path d={d} />
    </svg>
  );
}
