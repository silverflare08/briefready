export function BriefReadyLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="4" fill="#ffffff" />
      <rect x="6" y="6" width="24" height="24" rx="2" stroke="#1f3a5f" strokeWidth="2.2" />
      <line x1="11" y1="13" x2="25" y2="13" stroke="#1f3a5f" strokeWidth="2.2" strokeLinecap="square" />
      <line x1="11" y1="18.5" x2="20" y2="18.5" stroke="#1f3a5f" strokeWidth="2.2" strokeLinecap="square" />
      <path d="M11.5 24.2L14.5 27L21.5 20.5" stroke="#2b6b3f" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
