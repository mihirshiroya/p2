import { useState, type ReactNode } from "react"
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  ChartNoAxesColumn,
  ChartSpline,
  Check,
  ChevronDown,
  CircleCheck,
  Cpu,
  Gauge,
  LayoutGrid,
  Monitor,
  Plus,
  Search,
  Server,
  Thermometer,
  TriangleAlert,
  Zap,
  type LucideIcon,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { post, useRows, type Device, type Incident } from "./api"
import { date, Empty, fmt, go, Message, Modal, Rows, Status, Submit } from "./ui"
import "./fleet.css"

type Props = { devices: Device[]; alerts: Incident[]; admin: boolean }
const metrics = [
  { key: "utilization", title: "Device utilization", name: "Utilization", unit: "%", step: 20 },
  { key: "temperature", title: "Device temperature", name: "Temperature", unit: "°C", step: 20 },
  { key: "p99", title: "Inference latency", name: "p99 latency", unit: " ms", step: 5 },
  { key: "power", title: "Device power draw", name: "Power", unit: " W", step: 1 },
] as const
type Key = (typeof metrics)[number]["key"]
type Stat = [LucideIcon, string, ReactNode, ReactNode]
const tabs = [
  ["Overview", LayoutGrid],
  ["Devices", Server],
  ["Performance", ChartSpline],
  ["Alerts", Bell],
] as const
type Tab = (typeof tabs)[number][0]
const href = (id: string) => "#/devices/" + encodeURIComponent(id)
const reading = (n: number) => (Number.isFinite(n) ? String(+n.toFixed(1)) : "—")
function mean(devices: Device[], key: Key) {
  const readings = devices.filter((d) => d.online && Number.isFinite(d[key]))
  return readings.reduce((sum, d) => sum + d[key], 0) / readings.length
}

function Stats({ items }: { items: Stat[] }) {
  return (
    <div className="fl-stats">
      {items.map(([Icon, label, value, note]) => (
        <div key={label} className="fl-stat">
          <span>
            <Icon />
            {label}
          </span>
          <strong>{value}</strong>
          <div>{note}</div>
        </div>
      ))}
    </div>
  )
}

function Comparison({
  devices,
  selected,
  choose,
}: {
  devices: Device[]
  selected: Device
  choose: (id: string) => void
}) {
  const [key, setKey] = useState<Key>("utilization")
  const metric = metrics.find((m) => m.key === key)!
  const online = devices.filter((d) => d.online)
  const average = mean(devices, key)
  const top = Math.max(...online.map((d) => d[key]), 1)
  const bottom = Math.min(...online.map((d) => d[key]), 0)
  const floor = Math.floor(bottom / metric.step) * metric.step
  const step = Math.ceil((top - floor) / (metric.step * 5)) * metric.step
  const position = (v: number) => ((v - floor) * 20) / step
  return (
    <section className="fl-chart fl-panel">
      <div className="fl-chart-title">
        <div>
          <h2>{metric.title}</h2>
          <p>Latest reading per online device</p>
        </div>
        <label className="fl-select">
          <ChartNoAxesColumn />
          <select aria-label="Chart metric" value={key} onChange={(e) => setKey(e.target.value as Key)}>
            {metrics.map((m) => (
              <option value={m.key} key={m.key}>
                {m.name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      <div className="fl-plot" role="group" aria-label={metric.title}>
        <div className="fl-axis" aria-hidden>
          {[5, 4, 3, 2, 1, 0].map((i) => (
            <span key={i}>
              {floor + i * step}
              {metric.unit}
            </span>
          ))}
        </div>
        <div className="fl-scroll">
          <div className="fl-bars" style={{ minWidth: Math.max(1, online.length) * 88 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className="fl-guide" style={{ bottom: i * 20 + "%" }} />
            ))}
            {online.map((d) => {
              const active = selected.id === d.id
              const amount = reading(d[key]) + metric.unit
              return (
                <button
                  type="button"
                  key={d.id}
                  className="fl-bar"
                  aria-label={d.name + " " + amount}
                  title={d.name + " · " + amount + " · Show latency trend"}
                  aria-pressed={active}
                  onClick={() => choose(d.id)}
                >
                  <span className="fl-track">
                    <span className="fl-fill" style={{ height: position(d[key]) + "%" }}>
                      <span className="fl-amount">{amount}</span>
                    </span>
                  </span>
                  <span className="fl-name">{d.name}</span>
                </button>
              )
            })}
            <span className="fl-baseline" style={{ bottom: position(average) + "%" }} />
          </div>
        </div>
      </div>
      <div className="fl-legend">
        <span>
          <b />
          {metric.name}
        </span>
        <span>
          <b />
          Average{" "}
          <strong>
            {reading(average)}
            {metric.unit}
          </strong>
        </span>
      </div>
    </section>
  )
}

const colors = ["#008a56", "#ec8839", "#8577d4"]
const tick = { fontSize: 11, fill: "#797d79" }
function Trend({
  device,
  extended = false,
  thermal = false,
}: {
  device: Device
  extended?: boolean
  thermal?: boolean
}) {
  const history = useRows(`/metrics?device=${encodeURIComponent(device.id)}`)
  const [percentile, setPercentile] = useState<"p50" | "p95" | "p99">("p99")
  const rows = history.data?.slice(-120) || []
  const keys = thermal ? ["temperature", "power"] : extended ? ["p50", "p95", "p99"] : [percentile]
  return (
    <section className="fl-trend fl-panel">
      <div className="fl-chart-title">
        <div>
          <h2>{thermal ? "Temperature & power" : "Inference latency"}</h2>
          <p>
            {extended
              ? thermal
                ? "Temperature (°C) and power (W)"
                : "Latency percentiles in milliseconds"
              : device.name}
          </p>
        </div>
        {!extended && (
          <label className="fl-select">
            <select
              aria-label="Latency percentile"
              value={percentile}
              onChange={(e) => setPercentile(e.target.value as typeof percentile)}
            >
              {["p50", "p95", "p99"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
        )}
      </div>
      {!extended && (
        <strong className="fl-number">
          {reading(device[percentile])} <small>ms</small>
        </strong>
      )}
      <Message error={history.error} />
      {rows.length ? (
        <div className="fl-line">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows} margin={{ top: 8, right: 5, left: -26, bottom: 4 }}>
              <defs>
                {keys.map((key, i) => (
                  <linearGradient key={key} id={"trend-" + key} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={colors[i]} stopOpacity=".19" />
                    <stop offset="100%" stopColor={colors[i]} stopOpacity=".01" />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 4" stroke="#e3e6e3" vertical={false} />
              <XAxis
                dataKey="ts"
                tickFormatter={(ts) => new Date(ts).toLocaleTimeString([], { hour12: false })}
                tick={tick}
                minTickGap={20}
                axisLine={false}
                tickLine={false}
                tickMargin={9}
              />
              <YAxis
                tick={tick}
                axisLine={false}
                tickLine={false}
                domain={extended ? [0, "auto"] : ["auto", "auto"]}
                allowDecimals={false}
              />
              <Tooltip
                labelFormatter={(ts) => date(Number(ts))}
                contentStyle={{ borderRadius: 10, fontSize: 12, borderColor: "#dedfdd" }}
              />
              {extended && <Legend iconType="circle" iconSize={7} />}
              {keys.map((key, i) => (
                <Area
                  key={key}
                  dataKey={key}
                  type="monotone"
                  stroke={colors[i]}
                  fill={"url(#trend-" + key + ")"}
                  strokeWidth={2.2}
                  dot={rows.length === 1}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <Empty>Waiting for telemetry.</Empty>
      )}
      {!extended && (
        <a className="fl-view" href={href(device.id)}>
          View device <ArrowUpRight />
        </a>
      )}
    </section>
  )
}

export function Fleet({ devices, alerts, admin }: Props) {
  const [tab, setTab] = useState<Tab>("Overview")
  const [enrolling, setEnrolling] = useState(false)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("all")
  const [selected, setSelected] = useState("")
  const active = alerts.filter((a) => a.active)
  const online = devices.filter((d) => d.online)
  const current = online.find((d) => d.id === selected) || online[Math.floor(online.length / 2)]
  const filtered = devices.filter(
    (d) =>
      (filter === "all" || filter === (d.online ? "online" : "offline")) &&
      [d.name, d.id, d.board].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  )
  const overview = tab === "Overview"
  const affected = new Set(active.map((a) => a.device)).size
  const misses = online.reduce((n, d) => n + d.misses, 0)
  return (
    <div className="fl">
      <div className="fl-head">
        <span className="fl-head-icon">
          <ChartNoAxesColumn />
        </span>
        <div>
          <h1>Fleet analytics</h1>
          <p>Monitor device health, utilization and inference performance.</p>
        </div>
        {admin && (
          <button className="primary" onClick={() => setEnrolling(true)}>
            <Plus />
            Enroll device
          </button>
        )}
      </div>
      <div className="fl-tabs" role="group" aria-label="Fleet sections">
        {tabs.map(([title, Icon]) => (
          <button key={title} aria-pressed={tab === title} onClick={() => setTab(title)}>
            <Icon />
            {title}
          </button>
        ))}
      </div>
      {overview && (
        <Stats
          items={[
            [
              Monitor,
              "Online devices",
              <>
                {online.length}
                <small> / {devices.length}</small>
              </>,
              devices.length ? devices.length - online.length + " offline" : "Awaiting enrollment",
            ],
            [
              Thermometer,
              "Avg. temperature",
              <>
                {reading(mean(online, "temperature"))}
                <small> °C</small>
              </>,
              online.length
                ? "Peak " + reading(Math.max(...online.map((d) => d.temperature))) + " °C"
                : "Awaiting telemetry",
            ],
            [
              Gauge,
              "Avg. p99 latency",
              <>
                {reading(mean(online, "p99"))}
                <small> ms</small>
              </>,
              misses + (misses === 1 ? " deadline miss" : " deadline misses"),
            ],
            [
              TriangleAlert,
              "Active alerts",
              active.length,
              affected + " " + (affected === 1 ? "device" : "devices") + " affected",
            ],
          ]}
        />
      )}
      {(overview || tab === "Performance") &&
        (current ? (
          <div className="fl-charts">
            <Comparison devices={devices} selected={current} choose={setSelected} />
            <Trend device={current} />
          </div>
        ) : (
          <Empty>Charts appear when a device sends telemetry.</Empty>
        ))}
      {tab === "Performance" && (
        <Rows
          rows={online}
          columns={["Device", "Utilization", "p50", "p95", "p99", "Queue", "Power"]}
          render={(d) => [
            <a href={href(d.id)}>{d.name}</a>,
            fmt(d.utilization, "%"),
            fmt(d.p50, " ms"),
            fmt(d.p95, " ms"),
            fmt(d.p99, " ms"),
            d.queue,
            fmt(d.power, " W"),
          ]}
        />
      )}
      {(overview || tab === "Devices") && (
        <>
          <div className="fl-tools">
            <h2>
              Devices <small>{filtered.length}</small>
            </h2>
            <label className="fl-search">
              <Search />
              <input
                type="search"
                placeholder="Search devices"
                aria-label="Search devices"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className="fl-select">
              <select aria-label="Filter status" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </select>
              <ChevronDown />
            </label>
          </div>
          {!devices.length ? (
            <Empty>Waiting for the first device. Start a simulator or connect an edge agent.</Empty>
          ) : !filtered.length ? (
            <Empty>No devices match your filters.</Empty>
          ) : (
            <div className="fl-devices">
              {filtered.map((d) => {
                const count = active.filter((a) => a.device === d.id).length
                return (
                  <a key={d.id} className="card fl-device" href={href(d.id)}>
                    <div className="fl-device-title">
                      <Cpu />
                      <div>
                        <h3>{d.name}</h3>
                        <p>{d.board}</p>
                      </div>
                      <Status online={d.online} />
                    </div>
                    <div className="fl-metrics">
                      {metrics.slice(1).map((m) => (
                        <span key={m.key}>
                          {m.name}
                          <strong>{d.online ? fmt(d[m.key], m.unit) : "—"}</strong>
                        </span>
                      ))}
                    </div>
                    <div className="fl-usage">
                      Utilization <strong>{d.online ? fmt(d.utilization, "%") : "—"}</strong>
                    </div>
                    <progress aria-label="Utilization" max="100" value={d.online ? d.utilization : 0} />
                    <div className="fl-device-foot">
                      {d.id}
                      {count > 0 && (
                        <b>
                          {count} active {count === 1 ? "alert" : "alerts"}
                        </b>
                      )}
                      <ArrowUpRight />
                    </div>
                  </a>
                )
              })}
            </div>
          )}
        </>
      )}
      {(overview || tab === "Alerts") && (
        <>
          <div className="fl-tools">
            <h2>{overview ? "Active alerts" : "Alert history"}</h2>
            {overview && (
              <a href="#/alerts">
                View history <ArrowUpRight />
              </a>
            )}
          </div>
          <Alerts alerts={overview ? active.slice(0, 5) : alerts} />
        </>
      )}
      {enrolling && (
        <Modal title="Enroll device" close={() => setEnrolling(false)}>
          <Submit
            title="Enroll device"
            action={async (data) => {
              await post("/devices", Object.fromEntries(data))
              setEnrolling(false)
              setFilter("all")
              setSearch("")
              setTab("Devices")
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
    </div>
  )
}

export function Alerts({ alerts }: { alerts: Incident[] }) {
  return (
    <div className="fl-alerts">
      {!alerts.length ? (
        <div className="fl-clear">
          <CircleCheck />
          No alerts to display.
        </div>
      ) : (
        alerts.map((a) => (
          <a key={a.id} href={href(a.device)} className={a.active ? "active" : ""}>
            {a.active ? <TriangleAlert /> : <Check />}
            <div>
              <strong>{a.message}</strong>
              <p>
                {a.type} · {date(a.ts)}
              </p>
            </div>
            <span>{a.active ? "Active" : "Resolved"}</span>
            <ArrowUpRight />
          </a>
        ))
      )}
    </div>
  )
}

export function Detail({ device: d }: { device: Device }) {
  const history = useRows(`/metrics?device=${encodeURIComponent(d.id)}`)
  const rows = history.data?.slice(-15).reverse() || []
  return (
    <div className="fl">
      <button className="fl-back" onClick={() => go("/fleet")}>
        <ArrowLeft />
        Fleet overview
      </button>
      <div className="fl-head">
        <span className="fl-head-icon">
          <Cpu />
        </span>
        <div>
          <h1>{d.name}</h1>
          <p>
            {d.id} · {d.board} · {d.processors?.join(" / ") || "No processors reported"}
          </p>
        </div>
        <Status online={d.online} />
      </div>
      <Stats
        items={[
          [Gauge, "Utilization", fmt(d.utilization, "%"), "Last reading"],
          [Zap, "Queue depth", fmt(d.queue), "Pending jobs"],
          [Activity, "Misses", fmt(d.misses), "Deadline overruns"],
          [TriangleAlert, "Crashes", fmt(d.crashes), "Worker failures"],
        ]}
      />
      <div className="fl-charts fl-detail">
        <Trend device={d} extended />
        <Trend device={d} extended thermal />
      </div>
      <h2>Scheduler decisions</h2>
      <Rows
        rows={rows}
        columns={["Time", "Decision", "Queue", "p99", "Power"]}
        render={(r) => [date(r.ts), r.decision, r.queue, fmt(r.p99, " ms"), fmt(r.power, " W")]}
      />
    </div>
  )
}
