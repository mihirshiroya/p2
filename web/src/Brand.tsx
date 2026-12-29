export function Brand() {
  return (
    <strong className="brand">
      <svg viewBox="0 0 36 36" width="33" aria-hidden>
        <path fill="#5ee8ef" d="m18 1 17 9-17 9L1 10z" />
        <path fill="#4896ff" d="m1 14 17 9 17-9v6l-17 9-17-9z" />
        <path fill="#296ef5" d="m1 24 17 9 17-9v4l-17 8-17-8z" />
      </svg>
      EdgeFabric
    </strong>
  )
}

// Isometric processor assembly drawn from three reusable planes.
export function Assembly() {
  return (
    <svg className="assembly" viewBox="0 0 620 454" fill="none" aria-hidden>
      <defs>
        <linearGradient id="plane" x2="1" y2="1">
          <stop stopColor="#1658b8" />
          <stop offset="1" stopColor="#071a42" />
        </linearGradient>
        <linearGradient id="die" x2="1" y2=".6">
          <stop stopColor="#44e4ff" />
          <stop offset=".55" stopColor="#1684f7" />
          <stop offset="1" stopColor="#184cd4" />
        </linearGradient>
        <pattern id="mesh" patternUnits="userSpaceOnUse" width="16" height="16">
          <rect width="14" height="14" fill="#379cef" fillOpacity=".17" stroke="#94ecff" strokeWidth=".4" />
        </pattern>
        <g id="base">
          <rect x="-110" y="-110" width="220" height="220" rx="13" fill="url(#plane)" stroke="#58baff" />
          <rect x="-103" y="-103" width="206" height="206" rx="9" stroke="#7cbeff" opacity=".7" />
          {Array.from({ length: 4 }, (_, i) => (
            <g key={i} transform={`rotate(${i * 90})`}>
              <circle cx="-94" cy="-94" r="4" stroke="#8cddff" />
              {Array.from({ length: 18 }, (_, j) => (
                <path
                  key={j}
                  d={`M${j * 9 - 76} -98v${(j % 4) * 3 + 14}l8 8v20`}
                  stroke={j % 5 === 0 ? "#8af6ff" : "#2a77c9"}
                  strokeWidth="2"
                />
              ))}
            </g>
          ))}
          <rect x="-65" y="-65" width="130" height="130" rx="5" fill="#082357" stroke="#81cbff" />
          <rect x="-56" y="-56" width="112" height="112" fill="url(#die)" />
          <rect x="-56" y="-56" width="112" height="112" fill="url(#mesh)" />
        </g>
      </defs>
      {[-1, 1].map((s) => (
        <g key={s} transform={`translate(310 250) scale(${s} 1)`}>
          {Array.from({ length: 11 }, (_, j) => (
            <path key={j} d={`M20 ${j * 14}l135 -70v-46l175 -88`} stroke="#5fa9ff" opacity=".25" />
          ))}
          {[1, 4, 8].map((j) => (
            <g key={j} transform={`translate(155 ${j * 14 - 70})`} stroke="#59e9ff">
              <circle r="4" fill="#76faff" />
              <path d="M0 0v-46l62 -31" strokeWidth="2" />
            </g>
          ))}
          <path d="M184 75v-184" stroke="#75c5ff" strokeDasharray="6 5" />
        </g>
      ))}
      {[316, 224, 132].map((y) => (
        <g key={y} transform={`matrix(.86 .45 -.86 .45 310 ${y})`}>
          <rect x="-100" y="-100" width="218" height="218" rx="13" fill="#081d4d" stroke="#52bbff" />
          <use href="#base" />
        </g>
      ))}
    </svg>
  )
}
