import { ChevronRight, CircuitBoard, Cpu, TriangleAlert } from "lucide-react"
import type { Device, Incident } from "./api"
import { fmt } from "./ui"
import "./device-list.css"

type Props = {
  devices: Device[]
  alerts: Incident[]
}

const readings = [
  ["p99", "p99 latency", " ms"],
  ["temperature", "Temperature", " °C"],
  ["power", "Power", " W"],
] as const

export function DeviceList({ devices, alerts }: Props) {
  const counts = new Map<string, number>()
  for (const { active, device } of alerts) {
    if (active) counts.set(device, (counts.get(device) ?? 0) + 1)
  }

  const showAlerts = devices.some(({ id }) => counts.has(id))
  return (
    <div className={showAlerts ? "device-list with-alerts" : "device-list"}>
      <div className="dl-columns dl-heading" aria-hidden>
        <span>Device</span>
        <span>Status</span>
        <span>Utilization</span>
        {readings.map(([key, title]) => (
          <span key={key}>{title}</span>
        ))}
        {showAlerts && <span>Alerts</span>}
      </div>
      <ul aria-label="Device readings">
        {devices.map((d) => {
          const count = counts.get(d.id) ?? 0
          const Icon = d.processors?.some((p) => p.startsWith("Cortex")) ? CircuitBoard : Cpu
          const utilization = d.online && Number.isFinite(d.utilization) ? d.utilization : undefined
          return (
            <li key={d.id}>
              <a className="card dl-columns dl-row" href={"#/devices/" + encodeURIComponent(d.id)}>
                <span className="dl-identity">
                  <Icon aria-hidden />
                  <span>
                    <strong>{d.name}</strong>
                    <span>{d.board}</span>
                  </span>
                </span>
                <span className={d.online ? "dl-status online" : "dl-status"}>
                  {d.online ? "Online" : "Offline"}
                </span>
                <span className="dl-usage">
                  <span className="dl-label">Utilization</span>
                  <span className="dl-meter" aria-hidden>
                    {utilization !== undefined && <span style={{ width: utilization + "%" }} />}
                  </span>
                  {fmt(utilization, "%")}
                </span>
                {readings.map(([key, label, unit]) => (
                  <span className="dl-reading" key={key}>
                    <span className="dl-label">{label}</span>
                    {d.online ? fmt(d[key], unit) : "—"}
                  </span>
                ))}
                {showAlerts && (
                  <span className={count ? "dl-alert active" : "dl-alert"}>
                    {count > 0 && <TriangleAlert aria-hidden />}
                    {count}
                    <span className="dl-label">{count === 1 ? "alert" : "alerts"}</span>
                  </span>
                )}
                <ChevronRight className="dl-open" aria-hidden />
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
