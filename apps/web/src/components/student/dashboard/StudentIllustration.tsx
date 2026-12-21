/**
 * EDU-STUDENT-DASHBOARD-UI-001: an original illustration for the student dashboard: a student at a desk with a laptop,
 * an open notebook, books, a lamp, a globe and a plant, in soft blue light. Pure SVG: no image file, no script.
 * Decorative only: it carries no information, so it is hidden from assistive technology.
 */
export function StudentIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 340" className={className} aria-hidden focusable="false" data-testid="student-illustration">
      <defs>
        <radialGradient id="si-glow" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#dbeafe" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="si-desk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e3b99a" />
          <stop offset="100%" stopColor="#c99874" />
        </linearGradient>
        <linearGradient id="si-hoodie" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <ellipse cx="240" cy="170" rx="225" ry="160" fill="url(#si-glow)" />
      {/* chair */}
      <rect x="150" y="150" width="60" height="120" rx="26" fill="#5b6aa8" />
      {/* lamp */}
      <path d="M92 268 V176" stroke="#c9a46b" strokeWidth="5" strokeLinecap="round" />
      <path d="M68 176 L82 124 H122 L136 176 Z" fill="#fde9b8" />
      <ellipse cx="102" cy="270" rx="20" ry="5" fill="#c9a46b" />
      {/* shelf, books, globe */}
      <rect x="318" y="150" width="140" height="8" rx="3" fill="#e5ecf8" />
      <rect x="338" y="112" width="12" height="38" rx="2" fill="#f4b73f" />
      <rect x="352" y="106" width="12" height="44" rx="2" fill="#2f6fd6" />
      <rect x="366" y="118" width="12" height="32" rx="2" fill="#7aa7ea" />
      <circle cx="418" cy="124" r="22" fill="#5aa7e6" />
      <path d="M404 116c6-8 16-8 20-2s-2 10-8 12-14 6-12-10zm16 20c4-2 10 0 8 6s-10 4-8-6z" fill="#5fb36a" />
      <path d="M410 150h16v6h-16z" fill="#2f6fd6" />
      {/* plant */}
      <path d="M432 270c-16-26-18-52 2-78 12 22 14 50-2 78z" fill="#43a35a" />
      <path d="M432 270c22-18 40-34 38-66-26 12-40 36-38 66z" fill="#58b86a" />
      <path d="M432 270c-24-12-44-12-56-34 24-6 50 4 56 34z" fill="#3a9650" />
      <path d="M414 270h38l-5 32h-28z" fill="#f2f5fb" />
      {/* student */}
      <rect x="196" y="188" width="104" height="92" rx="40" fill="url(#si-hoodie)" />
      <rect x="226" y="190" width="44" height="60" rx="14" fill="#ffffff" />
      <circle cx="248" cy="108" r="46" fill="#f6cfa9" />
      <path d="M200 104c-6-44 30-66 62-58 34 6 44 36 34 60-6-20-22-30-46-30-22 0-40 10-50 28z" fill="#17254a" />
      <circle cx="232" cy="112" r="4.5" fill="#17254a" />
      <circle cx="264" cy="112" r="4.5" fill="#17254a" />
      <path d="M236 128c8 8 20 8 28 0" stroke="#17254a" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <circle cx="222" cy="124" r="6" fill="#f3a994" opacity="0.6" />
      <circle cx="274" cy="124" r="6" fill="#f3a994" opacity="0.6" />
      {/* arm writing */}
      <path d="M226 236c-14 10-26 22-40 28" stroke="#2f62d3" strokeWidth="22" strokeLinecap="round" fill="none" />
      <circle cx="184" cy="268" r="11" fill="#f6cfa9" />
      {/* laptop */}
      <path d="M262 214 L360 196 L372 262 L276 274 Z" fill="#c9d3e6" />
      <path d="M270 222 L352 206 L360 252 L278 264 Z" fill="#dce4f2" />
      <circle cx="314" cy="234" r="8" fill="#b4c1da" />
      {/* desk */}
      <rect x="40" y="268" width="400" height="22" rx="8" fill="url(#si-desk)" />
      <rect x="60" y="290" width="360" height="26" rx="6" fill="#d9e4f7" opacity="0.8" />
      {/* notebook and pencil cup */}
      <path d="M150 262 L232 252 L240 266 L158 274 Z" fill="#ffffff" stroke="#c9d3e6" strokeWidth="2" />
      <rect x="60" y="230" width="22" height="38" rx="5" fill="#ffffff" />
      <path d="M66 230l3-16m6 16l1-18m6 18l-1-14" stroke="#f4b73f" strokeWidth="3" strokeLinecap="round" />
      {/* books on the desk */}
      <rect x="112" y="246" width="70" height="12" rx="3" fill="#7c5ad6" />
      <rect x="106" y="234" width="76" height="12" rx="3" fill="#f4b73f" />
      <rect x="112" y="222" width="70" height="12" rx="3" fill="#2f6fd6" />
    </svg>
  );
}
