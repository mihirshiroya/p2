export function Mark({ size = 34, className }: { size?: number; className?: string }) {
  return <img className={className} src="/icon.svg" width={size} height={size} alt="" />
}

export function Brand() {
  return (
    <strong className="brand">
      <Mark />
      EdgeFabric
    </strong>
  )
}
