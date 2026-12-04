interface TeamCrestProps {
  shortName: string;
  colors: { primary: string; secondary: string };
  size?: number;
}

export function TeamCrest({ shortName, colors, size = 28 }: TeamCrestProps) {
  const label = shortName.slice(0, 3).toUpperCase();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M16 2L28 6.5V15.5C28 22.8 22.8 28.2 16 30C9.2 28.2 4 22.8 4 15.5V6.5L16 2Z"
        fill={colors.primary}
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.5"
      />
      <path
        d="M16 2L28 6.5V15.5C28 22.8 22.8 28.2 16 30V2Z"
        fill={colors.secondary}
        fillOpacity="0.35"
      />
      <text
        x="16"
        y="19"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="9"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}
