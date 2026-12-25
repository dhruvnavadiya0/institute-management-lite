const drawings = {
  students: (
    <>
      <path fill="currentColor" d="M16 30v16q17 14 38 0V29Z"/>
      <path fill="#282435" d="M16 32v13l21 6 17-18z"/>
      <path fill="currentColor" d="M3 24 35 10l33 14-33 15z"/>
      <path d="M35 24 59 31v14"/>
      <circle cx="35" cy="24" r="2" fill="#282435"/>
      <circle cx="59" cy="45" r="2.5" fill="#fff"/>
      <path fill="currentColor" d="m58 48-3 10h8l-3-10"/>
    </>
  ),
  collections: (
    <>
      {[49,40,31].map(y => (
        <g key={y} transform={`translate(0 ${y})`}>
          <path fill="currentColor" d="M6 0v8c0 9 36 9 36 0V0"/>
          <ellipse cx="24" cy="0" rx="18" ry="6" fill="#fff"/>
          <path d="M12 5v6m5-5v6m5-6v7"/>
        </g>
      ))}
      <g transform="rotate(12 46 28)">
        <circle cx="46" cy="28" r="20" fill="currentColor"/>
        <circle cx="46" cy="28" r="15" strokeWidth="1.4"/>
        <path d="M40 20h12m-12 5h12m-11-5c10 0 10 10-1 10l9 8"/>
      </g>
    </>
  ),
  fees: (
    <g transform="rotate(10 36 34)">
      <path fill="#282435" d="M18 11h39v46l-7-4-6 5-6-5-6 5-6-5-8 5Z"/>
      <path fill="#fff" d="M14 7h39v49l-7-4-6 5-6-5-6 5-6-5-8 5Z"/>
      <path d="M22 17h15m-15 8h23m-23 8h14m-14 8h9"/>
      <circle cx="51" cy="45" r="14" fill="currentColor"/>
      <path d="M51 38v8m0 5v1" strokeWidth="3"/>
    </g>
  ),
  attendance: (
    <g transform="rotate(-7 36 35)">
      <rect x="13" y="18" width="49" height="42" rx="5" fill="#282435"/>
      <rect x="10" y="14" width="49" height="42" rx="5" fill="#fff"/>
      <path fill="currentColor" d="M10 27v-8q0-5 5-5h39q5 0 5 5v8Z"/>
      <path d="M21 9v10m26-10v10" strokeWidth="3.5"/>
      <path d="m26 41 6 6 12-13" strokeWidth="3"/>
    </g>
  ),
};

export function MetricArt({ name }: { name: keyof typeof drawings }) {
  return (
    <svg viewBox="0 0 72 70" aria-hidden="true" fill="none" stroke="#282435"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {drawings[name]}
    </svg>
  );
}
