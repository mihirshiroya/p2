import { useState } from "react"
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Cpu,
  Gauge,
  Plus,
  Search,
  Thermometer,
  TriangleAlert,
  Zap,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { post, useRows, type Device, type Incident } from "./api"
import { date, Empty, fmt, go, Message, Modal, Rows, Status, Submit } from "./ui"

type Props = { devices: Device[]; alerts: Incident[]; admin: boolean }

function mean(devices: Device[], key: "temperature" | "p99" | "power") {
  const readings = devices.filter((d) => d.online && Number.isFinite(d[key]))
  return readings.reduce((sum, d) => sum + d[key], 0) / readings.length
}
export function Fleet({ devices, alerts, admin }: Props) {
  const [enrolling, setEnrolling] = useState(false)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("all")
  const active = alerts.filter((a) => a.active)
  const online = devices.filter((d) => d.online)
  const filtered = devices.filter(
    (d) =>
      (filter === "all" || filter === (d.online ? "online" : "offline")) &&
      [d.name, d.id, d.board].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <>
      <header>
        <div>
          <h1>Fleet overview</h1>
          <p>Monitor connected devices and inference health.</p>
        </div>
        {admin && (
          <button className="primary" onClick={() => setEnrolling(true)}>
            <Plus />
            Enroll device
          </button>
        )}
      </header>
      <section className="stats">
        <div>
          <i>
            <Cpu />
          </i>
          <span>Devices online</span>
          <strong>
            {online.length} <small>/ {devices.length}</small>
          </strong>
        </div>
        <div>
          <i>
            <Thermometer />
          </i>
          <span>Avg. temperature</span>
          <strong>
            {fmt(mean(devices, "temperature"))} <small>°C</small>
          </strong>
        </div>
        <div>
          <i>
            <Gauge />
          </i>
          <span>Avg. p99 latency</span>
          <strong>
            {fmt(mean(devices, "p99"))} <small>ms</small>
          </strong>
        </div>
        <div>
          <i>
            <TriangleAlert />
          </i>
          <span>Active alerts</span>
          <strong>{active.length}</strong>
        </div>
      </section>
      <header className="toolbar">
        <h2>
          Devices <small>{filtered.length}</small>
        </h2>
        <div className="controls">
          <label className="search">
            <Search />
            <input
              type="search"
              placeholder="Search devices"
              aria-label="Search devices"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select aria-label="Filter status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select>
        </div>
      </header>
      {!devices.length ? (
        <Empty>Waiting for the first device. Start a simulator or connect an edge agent.</Empty>
      ) : !filtered.length ? (
        <Empty>No devices match your filters.</Empty>
      ) : (
        <section className="grid">
          {filtered.map((d) => {
            const count = active.filter((a) => a.device === d.id).length
            return (
              <a key={d.id} className="card" href={"#/devices/" + encodeURIComponent(d.id)}>
                <header>
                  <i>
                    <Cpu />
                  </i>
                  <div>
                    <h3>{d.name}</h3>
                    <p>{d.board}</p>
                  </div>
                  <Status online={d.online} />
                </header>
                <div className="readings">
                  <span>
                    <Thermometer />
                    Temp<strong>{fmt(d.temperature, " °C")}</strong>
                  </span>
                  <span>
                    <Zap />
                    Power<strong>{fmt(d.power, " W")}</strong>
                  </span>
                  <span>
                    <Activity />
                    p99<strong>{fmt(d.p99, " ms")}</strong>
                  </span>
                </div>
                <div className="util">
                  <span>Utilization</span>
                  <b>{fmt(d.utilization, "%")}</b>
                </div>
                <progress aria-label="Utilization" max="100" value={d.utilization ?? 0} />
                <footer>
                  {count ? (
                    <b className="warn">
                      {count} active {count === 1 ? "alert" : "alerts"}
                    </b>
                  ) : (
                    d.id
                  )}
                  <ArrowUpRight />
                </footer>
              </a>
            )
          })}
        </section>
      )}
      <header className="toolbar">
        <h2>Active alerts</h2>
        <a href="#/alerts">View history →</a>
      </header>
      <Alerts alerts={active.slice(0, 5)} />
      {enrolling && (
        <Modal title="Enroll device" close={() => setEnrolling(false)}>
          <Submit
            title="Enroll device"
            action={async (data) => {
              await post("/devices", Object.fromEntries(data))
              setEnrolling(false)
              setFilter("all")
              setSearch("")
            }}
          >
            <label>
              Device ID
              <input name="id" required pattern="[a-zA-Z0-9_.\-]+" maxLength={64} placeholder="jetson-01" />
            </label>
            <label>
              Display name
              <input name="name" required maxLength={64} placeholder="Assembly line 1" />
            </label>
            <label>
              Board
              <input name="board" required maxLength={64} placeholder="Jetson Orin Nano" />
            </label>
            <p>The device appears online when the agent sends its first reading.</p>
          </Submit>
        </Modal>
      )}
    </>
  )
}
export function Alerts({ alerts }: { alerts: Incident[] }) {
  return (
    <Rows
      rows={alerts}
      columns={["Status", "Device", "Alert", "Message", "Time"]}
      empty="No alerts to display."
      render={(a) => [
        <span className={"badge " + (a.active ? "amber" : "")}>{a.active ? "Active" : "Resolved"}</span>,
        <a href={"#/devices/" + encodeURIComponent(a.device)}>{a.device}</a>,
        a.type,
        a.message,
        date(a.ts),
      ]}
    />
  )
}

const colors = ["#3872f8", "#8f5edb", "#0bb3a0"]
const tick = { fontSize: 11, fill: "#667789" }
function Trend({ name, keys, rows }: { name: string; keys: string[]; rows: object[] }) {
  return (
    <article>
      <h3>{name}</h3>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={235}>
          <AreaChart data={rows} margin={{ top: 20, right: 15, left: -15 }}>
            <CartesianGrid strokeDasharray="3 4" stroke="#e4eaf2" vertical={false} />
            <XAxis
              dataKey="ts"
              tickFormatter={(ts) => new Date(ts).toLocaleTimeString()}
              tick={tick}
              minTickGap={35}
              tickLine={false}
            />
            <YAxis tick={tick} axisLine={false} tickLine={false} />
            <Tooltip labelFormatter={(ts) => date(Number(ts))} />
            <Legend iconType="circle" iconSize={8} />
            {keys.map((k, i) => (
              <Area
                key={k}
                dataKey={k}
                type="monotone"
                stroke={colors[i]}
                fill={colors[i]}
                strokeWidth={2}
                fillOpacity={0.06}
                isAnimationActive={false}
                dot={rows.length === 1}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <Empty>Waiting for telemetry.</Empty>
      )}
    </article>
  )
}
export function Detail({ device: d }: { device: Device }) {
  const history = useRows(`/metrics?device=${encodeURIComponent(d.id)}`)
  const rows = history.data?.slice(-120) || []
  return (
    <>
      <button className="link" onClick={() => go("/fleet")}>
        <ArrowLeft />
        Fleet overview
      </button>
      <header>
        <div>
          <h1>{d.name}</h1>
          <p>
            {d.id} · {d.board} · {d.processors?.join(" / ") || "No processors reported"}
          </p>
        </div>
        <Status online={d.online} />
      </header>
      <Message error={history.error} />
      <section className="stats">
        <div>
          <span>Utilization</span>
          <strong>{fmt(d.utilization, "%")}</strong>
        </div>
        <div>
          <span>Queue depth</span>
          <strong>{fmt(d.queue)}</strong>
        </div>
        <div>
          <span>Misses</span>
          <strong>{fmt(d.misses)}</strong>
        </div>
        <div>
          <span>Crashes</span>
          <strong>{fmt(d.crashes)}</strong>
        </div>
      </section>
      <section className="pair">
        <Trend name="Inference latency (ms)" keys={["p50", "p95", "p99"]} rows={rows} />
        <Trend name="Temperature (°C) & power (W)" keys={["temperature", "power"]} rows={rows} />
      </section>
      <h2>Scheduler decisions</h2>
      <Rows
        rows={rows.slice(-15).reverse()}
        columns={["Time", "Decision", "Queue", "p99", "Power"]}
        render={(r) => [date(r.ts), r.decision, r.queue, fmt(r.p99, " ms"), fmt(r.power, " W")]}
      />
    </>
  )
}
