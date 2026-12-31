import { useId } from "react"

export function Mark({ size = 36, className }: { size?: number; className?: string }) {
  const id = useId()
  const signal = "M11 33h8l7-15 10 28 7-18 3 5h7"
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} fill="none" aria-hidden>
      <defs>
        <linearGradient id={id} x2=".3" y2="1">
          <stop stopColor="#25382a" />
          <stop offset=".45" stopColor="#0e1912" />
          <stop offset="1" stopColor="#050c08" />
        </linearGradient>
        <filter id={id + "-bloom"} x="-.5" y="-.5" width="2" height="2">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${id})`} />
      <rect x="1" y="1" width="62" height="62" rx="16" stroke="#b4ffb2" strokeOpacity=".18" strokeWidth="2" />
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d={signal} filter={`url(#${id}-bloom)`} stroke="#57fa51" strokeWidth="7" opacity=".7" />
        <path d={signal} stroke="#acff85" strokeWidth="4.5" />
      </g>
    </svg>
  )
}

export function Brand() {
  return (
    <strong className="brand">
      <Mark />
      EdgeFabric
    </strong>
  )
}
