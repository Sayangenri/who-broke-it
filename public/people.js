// The suspects. Each one is drawn from its commit id, so the same change always looks the same.
const HEADS = [
  '', // bare
  '<path d="M9 17q0-13 12-13t12 13l-3-3H12z"/>',
  '<path d="M4 14h34v3H4zM11 14V4q10-4 20 0v10z"/>',
  '<path d="M10 16Q8 3 21 3t11 13q5 10 2 16l-4-4V16H12v12l-4 4q-3-6 2-16z"/>',
  '<circle cx="21" cy="3" r="5"/><path d="M11 15q0-10 10-10t10 10z"/>',
  '<path d="M9 15q2-12 12-12t12 12h6v3H9z"/>',
  '<path d="M10 14 8 5l6 4 3-7 4 6 4-6 3 7 6-4-2 9z"/>',
];
// Head and shoulders keep their shape; only the legs differ in length.
const BODIES = [
  (h) => `M5 ${h}V52q0-16 16-16t16 16v${h - 52}H24V92h-6v${h - 92}z`,
  (h) => `M3 ${h}V54q0-18 18-18t18 18v${h - 54}H25V96h-8v${h - 96}z`,
  (h) => `M8 ${h}V50q0-14 13-14t13 14v${h - 50}h-10V90h-6v${h - 90}z`,
  (h) => `M3 ${h - 18} 9 50q2-14 12-14t12 14l6 ${h - 68}h-9v18h-6v-18h-6v18h-6v-18z`,
];

export const heightOf = (id) => 128 + ((parseInt(id.slice(0, 7), 16) * 7) % 12) * 7;

export function figure(id) {
  const n = parseInt(id.slice(0, 7), 16);
  const h = heightOf(id);
  return `<svg viewBox="0 0 42 ${h}" fill="currentColor" aria-hidden="true"><circle cx="21" cy="19" r="11"/><path d="M16 26h10v14H16z"/><g transform="translate(0 -3)">${HEADS[(n >> 4) % HEADS.length]}</g><path d="${BODIES[(n >> 9) % BODIES.length](h)}"/></svg>`;
}

export const inspector = () => `<svg viewBox="0 0 120 130" fill="none">
<path d="M20 130V92q0-30 38-30t38 30v38z" fill="#7a5a2f"/><path d="M58 62 44 80l14 14 14-14z" fill="#fbfcfa"/><path d="m58 78-6 8 6 22 6-22z" fill="#c42d1b"/>
<circle cx="58" cy="44" r="21" fill="#e9b48b"/><path d="M50 53q8 5 16 0" stroke="#14231f" stroke-width="3" stroke-linecap="round"/>
<path d="M20 31q38-15 76 0l-4 6q-34-11-68 0z" fill="#4f3818"/><path d="M34 28Q34 6 47 8q11 5 22 0 13-2 13 20-24-7-48 0z" fill="#5f451f"/><path d="M34 27q24-8 48 0v-5q-24-8-48 0z" fill="#14231f"/>
<circle cx="50" cy="43" r="2.6" fill="#14231f"/><circle cx="72" cy="43" r="12" fill="#ffffffaa" stroke="#14231f" stroke-width="4"/><circle cx="72" cy="43" r="4.4" fill="#14231f"/>
<path d="m81 52 13 17" stroke="#14231f" stroke-width="6" stroke-linecap="round"/><path d="M80 98q22-6 17-28" stroke="#6a4d26" stroke-width="15" stroke-linecap="round"/><circle cx="95" cy="70" r="8" fill="#e9b48b"/></svg>`;
