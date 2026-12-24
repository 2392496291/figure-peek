export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="3" y="2" width="21" height="28" rx="4" fill="#1c1917" />
      <rect x="7" y="6" width="13" height="3" rx="1.5" fill="#fbbf24" />
      <rect x="7" y="12" width="9" height="2" rx="1" fill="#a8a29e" />
      <rect x="7" y="16" width="11" height="2" rx="1" fill="#a8a29e" />
      <rect x="7" y="21" width="8" height="5" rx="1.5" fill="#f59e0b" />
      <circle cx="24" cy="23" r="5.5" fill="#fff" stroke="#d97706" strokeWidth="2" />
      <path d="M28 27l3 3" stroke="#d97706" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
