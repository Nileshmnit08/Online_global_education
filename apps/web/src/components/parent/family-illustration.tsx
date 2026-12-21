/**
 * EDU-PAR-003: an original illustration for the parent dashboard: two parents and a child on a sofa, sharing a tablet,
 * on a round platform in soft blue light. Pure SVG: no image file, no animation, no script.
 * Decorative only: it carries no information, so it is hidden from assistive technology.
 */
export function FamilyIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 360" className={className} aria-hidden focusable="false" data-testid="family-illustration">
      <defs>
        <radialGradient id="fi-glow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="60%" stopColor="#dbeafe" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#dbeafe" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fi-disc-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#bfdbfe" />
          <stop offset="100%" stopColor="#93c5fd" />
        </linearGradient>
        <linearGradient id="fi-disc-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8fbff" />
          <stop offset="100%" stopColor="#e0ecff" />
        </linearGradient>
        <linearGradient id="fi-sofa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4f72d8" />
          <stop offset="100%" stopColor="#2f4fb0" />
        </linearGradient>
        <linearGradient id="fi-seat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5b7fe2" />
          <stop offset="100%" stopColor="#3a5cc0" />
        </linearGradient>
        <linearGradient id="fi-screen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#bfdbfe" />
          <stop offset="100%" stopColor="#60a5fa" />
        </linearGradient>
        <filter id="fi-soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      {/* Light and platform */}
      <ellipse cx="240" cy="170" rx="230" ry="165" fill="url(#fi-glow)" />
      <ellipse cx="240" cy="292" rx="200" ry="52" fill="url(#fi-disc-side)" />
      <ellipse cx="240" cy="282" rx="200" ry="50" fill="url(#fi-disc-top)" />
      <ellipse cx="240" cy="282" rx="178" ry="42" fill="none" stroke="#93c5fd" strokeWidth="2" opacity="0.8" />
      <ellipse cx="240" cy="282" rx="150" ry="34" fill="#ffffff" opacity="0.7" />
      <ellipse cx="240" cy="284" rx="128" ry="26" fill="#e2e8f0" opacity="0.75" />

      {/* Shadow under the sofa */}
      <ellipse cx="240" cy="268" rx="138" ry="16" fill="#1e3a8a" opacity="0.18" filter="url(#fi-soft)" />

      {/* Lamp and side table, left */}
      <ellipse cx="78" cy="268" rx="22" ry="6" fill="#1e3a8a" opacity="0.15" />
      <rect x="74" y="200" width="8" height="66" rx="3" fill="#b45309" opacity="0.85" />
      <ellipse cx="78" cy="200" rx="24" ry="7" fill="#d6a46b" />
      <rect x="75" y="140" width="5" height="60" rx="2" fill="#cbd5e1" />
      <circle cx="78" cy="128" r="34" fill="#fff7d6" opacity="0.55" filter="url(#fi-soft)" />
      <path d="M60 140 L96 140 L90 112 L66 112 Z" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="1.5" />

      {/* Plant, right */}
      <ellipse cx="408" cy="268" rx="22" ry="6" fill="#1e3a8a" opacity="0.15" />
      <path d="M392 236 L424 236 L419 266 L397 266 Z" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.5" />
      <path d="M408 236 C400 200 380 186 366 178 C384 196 396 214 404 236 Z" fill="#16a34a" />
      <path d="M408 236 C410 196 422 170 440 156 C430 180 420 206 412 236 Z" fill="#22c55e" />
      <path d="M408 236 C398 210 404 176 412 150 C418 182 414 210 410 236 Z" fill="#15803d" />
      <path d="M408 236 C420 214 440 204 456 200 C440 214 424 226 412 238 Z" fill="#4ade80" />

      {/* Sofa */}
      <rect x="118" y="132" width="244" height="86" rx="24" fill="url(#fi-sofa)" />
      <rect x="128" y="142" width="108" height="62" rx="18" fill="#5577dc" opacity="0.55" />
      <rect x="244" y="142" width="108" height="62" rx="18" fill="#5577dc" opacity="0.55" />
      <rect x="104" y="196" width="272" height="48" rx="16" fill="url(#fi-seat)" />
      <rect x="92" y="168" width="40" height="80" rx="18" fill="#3b5cc4" />
      <rect x="348" y="168" width="40" height="80" rx="18" fill="#3b5cc4" />
      <rect x="120" y="244" width="8" height="16" rx="2" fill="#7c5a3a" />
      <rect x="352" y="244" width="8" height="16" rx="2" fill="#7c5a3a" />

      {/* Parent, left: light blue shirt */}
      <path d="M152 208 C150 240 156 262 160 268 L176 268 C178 250 180 228 186 212 Z" fill="#1e3a8a" />
      <path d="M186 212 C190 236 194 256 196 268 L180 268 C176 248 172 230 170 214 Z" fill="#23408f" />
      <ellipse cx="166" cy="271" rx="12" ry="5" fill="#f8fafc" stroke="#cbd5e1" />
      <ellipse cx="190" cy="271" rx="12" ry="5" fill="#f8fafc" stroke="#cbd5e1" />
      <path d="M140 150 C140 132 156 124 172 124 C188 124 202 134 204 152 L208 212 L144 214 Z" fill="#93c5fd" />
      <path d="M172 124 L172 214" stroke="#7fb3f5" strokeWidth="2" />
      <path d="M200 160 C214 176 222 190 228 200 L218 208 C210 196 200 184 194 176 Z" fill="#93c5fd" />
      <rect x="165" y="110" width="14" height="16" rx="6" fill="#e0a878" />
      <circle cx="172" cy="96" r="20" fill="#e8b48a" />
      <path d="M152 94 C150 74 168 68 180 72 C192 76 196 86 192 96 C186 86 172 84 160 92 Z" fill="#1f2937" />
      <path d="M166 104 Q172 108 178 104" stroke="#9a5b3c" strokeWidth="2" fill="none" strokeLinecap="round" />

      {/* Parent, right: coral top */}
      <path d="M284 210 C286 234 288 254 290 268 L306 268 C306 248 306 228 304 212 Z" fill="#1e3a8a" />
      <path d="M300 212 C306 234 312 254 314 268 L298 268 C296 250 294 230 292 214 Z" fill="#23408f" />
      <ellipse cx="296" cy="271" rx="12" ry="5" fill="#f8fafc" stroke="#cbd5e1" />
      <ellipse cx="310" cy="271" rx="12" ry="5" fill="#f8fafc" stroke="#cbd5e1" />
      <path d="M274 152 C276 134 290 126 306 126 C322 126 336 136 336 154 L334 214 L272 214 Z" fill="#f4a29a" />
      <path d="M278 162 C264 178 256 192 252 202 L262 208 C270 196 278 184 284 176 Z" fill="#f4a29a" />
      <rect x="299" y="112" width="14" height="16" rx="6" fill="#d99b6c" />
      <circle cx="306" cy="98" r="19" fill="#e2a679" />
      <path d="M286 100 C282 76 300 66 314 70 C330 74 334 92 330 112 C334 132 326 140 322 144 C326 124 322 104 316 92 C306 88 294 92 286 100 Z" fill="#111827" />
      <path d="M300 106 Q306 110 312 106" stroke="#9a5b3c" strokeWidth="2" fill="none" strokeLinecap="round" />

      {/* Child, centre: yellow top, holding the tablet */}
      <path d="M220 222 C220 240 222 256 224 266 L236 266 C236 250 236 236 236 224 Z" fill="#1e40af" />
      <path d="M238 224 C240 240 242 256 244 266 L256 266 C254 250 252 236 250 222 Z" fill="#1e40af" />
      <ellipse cx="230" cy="269" rx="10" ry="4.5" fill="#f8fafc" stroke="#cbd5e1" />
      <ellipse cx="250" cy="269" rx="10" ry="4.5" fill="#f8fafc" stroke="#cbd5e1" />
      <path d="M214 168 C214 154 226 148 240 148 C254 148 266 154 266 168 L264 226 L216 226 Z" fill="#facc15" />
      <rect x="234" y="136" width="12" height="14" rx="5" fill="#d99b6c" />
      <circle cx="240" cy="124" r="17" fill="#e5ab80" />
      <path d="M223 122 C222 104 238 100 248 104 C258 108 260 118 256 124 C250 116 238 114 230 120 Z" fill="#1f2937" />
      <path d="M234 131 Q240 135 246 131" stroke="#9a5b3c" strokeWidth="2" fill="none" strokeLinecap="round" />
      <g transform="rotate(-8 240 190)">
        <rect x="214" y="176" width="52" height="36" rx="5" fill="#334155" />
        <rect x="218" y="180" width="44" height="28" rx="3" fill="url(#fi-screen)" />
        <rect x="223" y="185" width="18" height="3" rx="1.5" fill="#ffffff" opacity="0.9" />
        <rect x="223" y="191" width="30" height="3" rx="1.5" fill="#ffffff" opacity="0.7" />
        <rect x="223" y="197" width="24" height="3" rx="1.5" fill="#ffffff" opacity="0.7" />
      </g>
      <circle cx="214" cy="204" r="7" fill="#e5ab80" />
      <circle cx="266" cy="198" r="7" fill="#e5ab80" />
    </svg>
  );
}
