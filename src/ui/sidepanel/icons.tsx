const symbols = {
  languages: (
    <>
      <path d="M3 5h12M9 2v3m3 0c-.6 5-4.3 10-9 12m3-9c1.1 2.5 2.5 4.4 5.4 6M12 21l4.8-12 4.8 12m-7.9-4h6.2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.6" />
      <rect x="14" y="3" width="7" height="7" rx="1.6" />
      <rect x="3" y="14" width="7" height="7" rx="1.6" />
      <rect x="14" y="14" width="7" height="7" rx="1.6" />
    </>
  ),
  down: (
    <>
      <path d="M6 9l6 6 6-6" />
    </>
  ),
  layers: (
    <>
      <path d="m12 2 10 5-10 5L2 7Zm-9.8 10 9.8 5 9.8-5M2.2 17l9.8 5 9.8-5" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.35" />
      <path d="M9.2 3.65 9.8 2h4.4l.6 1.65a2.65 2.65 0 0 0 2.9 1.64l1.72-.31 2.15 3.78-1.11 1.36a2.86 2.86 0 0 0 0 3.76l1.11 1.36-2.15 3.78-1.72-.31a2.65 2.65 0 0 0-2.9 1.64L14.2 22H9.8l-.6-1.65a2.65 2.65 0 0 0-2.9-1.64l-1.72.31-2.15-3.78 1.11-1.36a2.86 2.86 0 0 0 0-3.76L2.43 8.76l2.15-3.78 1.72.31a2.65 2.65 0 0 0 2.9-1.64Z" />
    </>
  ),
  volume: (
    <>
      <path d="M11 4 5.5 9H3v6h2.5l5.5 5V4Zm4 4.3c1.8 2.1 1.8 5.3 0 7.4M18 5c3.8 3.7 3.8 10.3 0 14" />
    </>
  ),
  x: (
    <>
      <path d="m5 5 14 14m0-14L5 19" />
    </>
  ),
  swap: (
    <>
      <path d="M3.5 7.5h17l-4-4M20.5 16.5h-17l4 4" />
    </>
  ),
  star: (
    <>
      <path d="m12 2.3 3.04 6.12 6.81 1.01-4.91 4.79 1.17 6.8L12 17.81l-6.11 3.21 1.17-6.8-4.91-4.79 6.81-1.01Z" />
    </>
  ),
  clipboard: (
    <>
      <rect x="8" y="2" width="8" height="5" rx="1.5" />
      <path d="M8 4.5H6q-2 0-2 2V20q0 2 2 2h12q2 0 2-2V6.5q0-2-2-2h-2M8 12h8m-8 4h5" />
    </>
  ),
  book: (
    <>
      <path d="M12 6c-3-2.2-6-2.4-10-1v14c4-1.4 7-1.2 10 1 3-2.2 6-2.4 10-1V5c-4-1.4-7-1.2-10 1v14" />
    </>
  ),
  image: (
    <>
      <rect x="2.5" y="3.5" width="19" height="17" rx="3" />
      <circle cx="8" cy="9" r="1.5" />
      <path d="m4 19 5-5 2.5 2.5L17 11l4 4" />
    </>
  ),
  select: (
    <>
      <path d="M4 8V5q0-2 2-2h3m6 0h3q2 0 2 2v3M4 16v3q0 2 2 2h3m6 0h3q2 0 2-2v-3M9 8h6m-3 0v8m-2 0h4" />
    </>
  ),
  enter: (
    <>
      <path d="M20 5v10H4m5-5-5 5 5 5" />
    </>
  ),
  repeat: (
    <>
      <path d="M3 7h3q3 0 6 5t6 5h3m-3-3 3 3-3 3M3 17h3q2.2 0 3.5-2M14.5 9Q16 7 18 7h3m-3-3 3 3-3 3" />
    </>
  ),
  pen: (
    <>
      <path d="m15 5 4 4M4 16 17 3q1.6-1.6 3.2 0l.8.8q1.6 1.6 0 3.2L8 20l-5 1Z M13 21h8" />
    </>
  ),
  list: (
    <>
      <path d="M8 5h13M8 12h13M8 19h8M3 5h.4M3 12h.4M3 19h.4" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="13" height="13" rx="2.5" />
      <path d="M16 5V4q0-1.5-2-1.5H5q-2 0-2 2V14q0 2 2 2h.5" />
    </>
  ),
  history: (
    <>
      <path d="M3 4.5V10h5.5M3 10a9.1 9.1 0 1 1 .8 6.2M12 7v5l3.5 2" />
    </>
  ),
  expand: (
    <>
      <path d="M4 9V5q0-1 1-1h4m6 0h4q1 0 1 1v4m0 6v4q0 1-1 1h-4m-6 0H5q-1 0-1-1v-4" />
    </>
  ),
  shrink: (
    <>
      <path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5" />
    </>
  ),
  arrow: (
    <>
      <path d="M3 12h17m-6-6 6 6-6 6" />
    </>
  ),
  edit: (
    <>
      <path d="M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M14.5 5l4.4 4.4m-10.4 6 .9-4.3 8-8a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3l-8 8-4.4.8Z" />
    </>
  ),
  stop: (
    <>
      <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
    </>
  ),
};
export type IconName = keyof typeof symbols;
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      class={`wb-icon wb-${name}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      {symbols[name]}
    </svg>
  );
}
export function BrandMark() {
  return (
    <svg class="side-logo" viewBox="0 0 44 44" aria-hidden="true">
      <path
        fill="#80ae91"
        d="M39 5.2C32 4.5 27 6 22 10.3v29c5.4-4.8 10-6.3 17.3-5.9 1.6.1 2.7-1.2 2.7-2.8V8.1A3 3 0 0 0 39 5.2Z"
      />
      <path
        fill="#24684f"
        d="M39 10.6c-5-1.3-12.4.8-17 4.5v24.2c6.1-3.8 11.8-5.3 18-4.2a2.2 2.2 0 0 0 2.5-2.3V13.6q0-2.3-3.5-3Z"
      />
      <path
        fill="#154e3e"
        d="M4.9 3.6c7.4.3 14 3.5 18 8.7v27.4c-6.3-4.3-11.4-5.6-18.4-5.4-1.7 0-3-1.3-3-3.4V7q0-3.4 3.4-3.4Z"
      />
      <g
        fill="none"
        stroke="#fbfef5"
        stroke-width="2.15"
        stroke-linejoin="round"
        stroke-linecap="round"
      >
        <path d="m11.8 11.7 1.1 2m-6.4 2.2h11.7m-2.8.4c-.8 5-4.4 8.6-8.6 10.9m2.4-8c1.7 4 5.1 6.6 9.1 8.1m8.7 1.3 5.2-12.4 4.9 12.4m-8.7-3.8h7.3" />
      </g>
    </svg>
  );
}
