interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = '' }: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-3 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="ea-grad-gold" x1="2" y1="6" x2="22" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E8D5B5" />
            <stop offset="55%" stopColor="#C9A461" />
            <stop offset="100%" stopColor="#9C7838" />
          </linearGradient>
          <linearGradient id="ea-grad-wine" x1="12" y1="6" x2="30" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B84B66" />
            <stop offset="100%" stopColor="#6E182D" />
          </linearGradient>
        </defs>
        <circle cx="12.5" cy="16" r="8" stroke="url(#ea-grad-gold)" strokeWidth="1.9" />
        <circle cx="19.5" cy="16" r="8" stroke="url(#ea-grad-wine)" strokeWidth="1.9" />
      </svg>
      <span className="font-display text-[1.45rem] leading-none font-semibold tracking-[0.01em] text-[#F5ECE0]">
        Entre adultes
      </span>
    </span>
  );
}
