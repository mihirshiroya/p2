import { useEffect, useState, type ReactNode } from "react"
import { Download, ArrowLeftRight, Search, FileImage, ChevronLeft, ChevronRight } from "lucide-react"
import { type Device, type Benchmark, type Estimate, useRows, downloadReport, post } from "./api"
import "./operations.css"
import { date, field, fmt, Message, Modal, Rows, SelectDevice, Submit } from "./ui"

export function Metrics({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="op-metrics">
      {items.map(([label, value]) => (
        <div className="op-metric" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Tabs({
  items,
  selected,
  choose,
}: {
  items: string[]
  selected: string
  choose: (value: string) => void
}) {
  return (
    <div className="op-tabs">
      {items.map((item) => (
        <button key={item} aria-pressed={item === selected} onClick={() => choose(item)}>
          {item}
        </button>
      ))}
    </div>
  )
}
export function Blank({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="op-blank">
      <h3>{title}</h3>
      <p>{hint}</p>
      {children}
    </div>
  )
}
function title(run: Benchmark) {
  return run.device + " · " + date(run.ts) + " · " + run.samples + " samples"
}
function Compare({ runs }: { runs: Benchmark[] }) {
  const [left, setLeft] = useState((runs.slice(1).find((r) => r.device === runs[0].device) || runs[1]).id)
  const [right, setRight] = useState(runs[0].id)
  const a = runs.find((r) => r.id === left) || runs[1]
  const b = runs.find((r) => r.id === right) || runs[0]
  return (
    <article className="op-panel">
      <header>
        <h3>Compare runs</h3>
        <button
          onClick={() => {
            setLeft(b.id)
            setRight(a.id)
          }}
        >
          <ArrowLeftRight />
          Swap
        </button>
      </header>
      <section className="op-pair">
        <label>
          <span className="op-key">Baseline</span>
          <select value={a.id} onChange={(e) => setLeft(e.target.value)}>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {title(r)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="op-key op-green">Candidate</span>
          <select value={b.id} onChange={(e) => setRight(e.target.value)}>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {title(r)}
              </option>
            ))}
          </select>
        </label>
      </section>
      {a.id !== b.id && a.device !== b.device && (
        <p className="op-context">
          These runs used different devices. Differences include the effect of hardware and workload.
        </p>
      )}
      {a.id !== b.id ? (
        <div className="op-chart">
          {(["p50", "p95", "p99", "power"] as const).map((k) => {
            const unit = k === "power" ? " W" : " ms"
            const scale = Math.max(a[k], b[k]) || 1
            const delta = +(b[k] - a[k]).toFixed(2)
            return (
              <div key={k}>
                <header>
                  <strong>{k === "power" ? "Power" : k.toUpperCase()}</strong>
                  <span className={"op-delta " + (delta > 0 ? "op-high" : delta < 0 ? "op-low" : "")}>
                    {delta > 0 ? "+" : ""}
                    {fmt(delta, unit)}
                  </span>
                </header>
                {[a, b].map((r) => (
                  <div key={r.id} className="op-bar">
                    <div className="op-track">
                      <span style={{ width: (100 * r[k]) / scale + "%" }} />
                    </div>
                    {fmt(r[k], unit)}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      ) : (
        <p>Select two different runs.</p>
      )}
    </article>
  )
}
export function Benchmarks({ devices, operate }: { devices: Device[]; operate: boolean }) {
  const runs = useRows("/benchmarks")
  const [device, setDevice] = useState("")
  const history = (runs.data || []).filter((r) => !device || device === r.device)
  const [launch, setLaunch] = useState(false)
  const [error, setError] = useState<unknown>()
  return (
    <>
      <header>
        <div>
          <h1>Benchmarks</h1>
          <p>Each run averages latency percentiles and power across up to 120 device samples.</p>
        </div>
        {operate && (
          <button className="primary" onClick={() => setLaunch(true)}>
            Run benchmark
          </button>
        )}
      </header>
      <Message error={runs.error || error} />
      {runs.data && runs.data.length > 1 && <Compare runs={runs.data} />}
      <section className="op-table">
        <header>
          <h2>Run history</h2>
          {!!runs.data?.length && (
            <select
              aria-label="Filter history by device"
              value={device}
              onChange={(e) => setDevice(e.target.value)}
            >
              <option value="">All devices</option>
              {Array.from(new Set(runs.data.map((r) => r.device))).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          )}
        </header>
        {!runs.data?.length ? (
          <Blank
            title={
              runs.isLoading
                ? "Loading reports…"
                : runs.error
                  ? "Reports unavailable"
                  : "No benchmark reports yet"
            }
            hint={
              operate
                ? "Run a benchmark to summarize recent telemetry. Run a second to compare latency and power."
                : "Reports will appear after an operator runs a benchmark."
            }
          />
        ) : (
          <Rows
            rows={history}
            columns={["Device", "Time", "Samples", "p50", "p95", "p99", "Power", "Report"]}
            render={(r) => [
              r.device,
              date(r.ts),
              r.samples,
              fmt(r.p50, " ms"),
              fmt(r.p95, " ms"),
              fmt(r.p99, " ms"),
              fmt(r.power, " W"),
              <button
                onClick={() => {
                  setError(null)
                  downloadReport(r.id).catch(setError)
                }}
              >
                <Download />
                JSON
              </button>,
            ]}
          />
        )}
        {runs.data?.length === 1 && <p className="op-note">Run a second benchmark to compare results.</p>}
      </section>
      {launch && (
        <Modal title="Run benchmark" close={() => setLaunch(false)}>
          <Submit
            title="Create report"
            disabled={!devices.length}
            action={async (data) => {
              await post("/benchmarks", { device: field(data, "device") })
              setLaunch(false)
            }}
          >
            <SelectDevice devices={devices} />
            <p>
              {devices.length
                ? "Each report uses up to 120 recent telemetry samples."
                : "Connect a device before creating a report."}
            </p>
          </Submit>
        </Modal>
      )}
    </>
  )
}

export function Playground({ devices }: { devices: Device[] }) {
  const [estimate, set] = useState<Estimate>()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!file) {
      setPreview("")
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <>
      <header>
        <div>
          <h1>Playground</h1>
          <p>Simulate placement using the latest device telemetry. The image is checked for format only.</p>
        </div>
      </header>
      <section className="op-pair">
        <article className="op-panel">
          <h3>Test input</h3>
          <Submit
            title="Estimate placement"
            disabled={!devices.length}
            action={async (data) => {
              set(undefined)
              if ((data.get("file") as File).size > 5 * 1024 * 1024)
                throw new Error("The maximum file size is 5 MB.")
              setBusy(true)
              try {
                set(await post<Estimate>("/playground", data))
              } finally {
                setBusy(false)
              }
            }}
          >
            <fieldset className="op-field" disabled={busy} onChange={() => set(undefined)}>
              <SelectDevice devices={devices} />
              <label className="op-file">
                {preview ? <img src={preview} alt="Test image preview" /> : <FileImage />}
                <strong>{file?.name || "Choose a test image"}</strong>
                <span>JPEG or PNG, up to 5 MB</span>
                <input
                  type="file"
                  aria-label="Test image (JPEG or PNG, up to 5 MB)"
                  name="file"
                  required
                  accept="image/jpeg,image/png"
                  onChange={(e) => setFile(e.target.files?.[0])}
                />
              </label>
              {!devices.length && <p>Connect a device to estimate placement.</p>}
            </fieldset>
          </Submit>
        </article>
        <article className="op-panel" aria-live="polite">
          <header>
            <h3>Scheduling estimate</h3>
          </header>
          {!estimate ? (
            <Blank
              title={busy ? "Estimating placement…" : file ? "Image selected" : "Waiting for a test image."}
              hint="Select a device and image to see the processor, model variant and estimated latency."
            />
          ) : (
            <div className="op-estimate">
              <div className="op-metric">
                <div className="op-caption">Estimated latency</div>
                <strong>{fmt(estimate.latency, " ms")}</strong>
                <div className="op-track">
                  <span style={{ width: Math.min(100, estimate.latency) + "%" }} />
                </div>
                <small>
                  {estimate.latency > 100
                    ? fmt(estimate.latency - 100, " ms over the 100 ms deadline")
                    : fmt(100 - estimate.latency, " ms left before the 100 ms deadline")}
                </small>
              </div>
              <header>
                <span>Processor</span>
                <strong>{estimate.processor}</strong>
              </header>
              <header>
                <span>Variant</span>
                <strong>{estimate.variant}</strong>
              </header>
              <p>{estimate.decision}</p>
            </div>
          )}
        </article>
      </section>
    </>
  )
}
const faultNames: Record<string, string> = {
  normal: "Normal",
  heat: "High temperature",
  load: "Excess load",
  crash: "Worker crash",
  offline: "Network outage",
}
export function Simulator({ devices }: { devices: Device[] }) {
  const [target, setTarget] = useState<Device>()
  const [group, setGroup] = useState("All devices")
  const active = devices.filter((d) => d.fault && d.fault !== "normal")
  const filtered =
    group === "All devices"
      ? devices
      : group === "Fault active"
        ? active
        : devices.filter((d) => !active.includes(d))
  const online = filtered.filter((d) => d.online)
  const mean = online.length ? online.reduce((sum, d) => sum + d.utilization, 0) / online.length : undefined
  const latest = Math.max(0, ...filtered.map((d) => d.ts))
  return (
    <>
      <header>
        <div>
          <h1>Simulator</h1>
          <p>Fault changes take effect at the next simulator check-in.</p>
        </div>
      </header>
      {!!devices.length && (
        <>
          <div className="op-tools">
            <Tabs items={["All devices", "Normal", "Fault active"]} selected={group} choose={setGroup} />
            {latest > 1 && <small>Latest reading · {date(latest)}</small>}
          </div>
          <Metrics
            items={[
              ["Online", online.length + " / " + filtered.length],
              ["Mean utilization", fmt(mean, "%")],
              ["Faults active", filtered.filter((d) => active.includes(d)).length],
            ]}
          />
        </>
      )}
      <section className="op-table">
        <header>
          <h2>Device controls</h2>
          <small>Utilization average includes online devices only.</small>
        </header>
        {!devices.length ? (
          <Blank
            title="No devices connected"
            hint="Connect a simulator to test heat, load, worker crashes and network outages."
          />
        ) : (
          <Rows
            rows={filtered}
            empty="No devices in this group."
            columns={["Device", "Temperature", "Utilization", "Power", "Fault", "Last reading", "Action"]}
            render={(d) => [
              <div>
                <a className="op-device" href={"#/devices/" + encodeURIComponent(d.id)}>
                  {d.name}
                </a>
                <small>
                  {d.board}
                  {!d.online ? " · Offline" : ""}
                </small>
              </div>,
              <span className={"op-sensor " + (d.online && d.temperature >= 80 ? "op-high" : "")}>
                {d.online ? fmt(d.temperature, " °C") : "—"}
              </span>,
              <div>
                <span className="op-sensor">{d.online ? fmt(d.utilization, "%") : "—"}</span>
                <div className="op-track">
                  <span style={{ width: (d.online ? d.utilization : 0) + "%" }} />
                </div>
              </div>,
              <span className="op-sensor">{d.online ? fmt(d.power, " W") : "—"}</span>,
              <span className={active.includes(d) ? "op-high" : ""}>
                {faultNames[d.fault] || d.fault || "Normal"}
              </span>,
              d.ts > 1 ? date(d.ts) : "Awaiting data",
              <button onClick={() => setTarget(d)}>Change fault</button>,
            ]}
          />
        )}
      </section>
      {target && (
        <Modal title={"Simulate · " + target.name} close={() => setTarget(undefined)}>
          <Submit
            title="Apply fault"
            action={async (data) => {
              await post("/devices/" + encodeURIComponent(target.id) + "/fault", {
                fault: field(data, "fault"),
              })
              setTarget(undefined)
            }}
          >
            <label>
              Fault mode
              <select name="fault" defaultValue={target.fault}>
                {Object.entries(faultNames).map(([key, name]) => (
                  <option key={key} value={key}>
                    {key === "normal" ? "Normal operation" : name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {target.id} currently requests {faultNames[target.fault]?.toLowerCase() || "normal"} mode.
              Choose normal operation to clear a fault.
            </p>
          </Submit>
        </Modal>
      )}
    </>
  )
}
export function Admin() {
  const users = useRows("/users")
  const audit = useRows("/audit")
  const [creating, setCreating] = useState(false)
  const [query, search] = useState("")
  const [page, setPage] = useState(0)
  const usersList = users.data || []
  const log = (audit.data || []).filter((r) =>
    (r.actor + " " + r.action).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const pageSize = 8
  return (
    <>
      <header>
        <div>
          <h1>Administration</h1>
        </div>
        <button className="primary" onClick={() => setCreating(true)}>
          Add user
        </button>
      </header>
      <Message error={users.error || audit.error} />
      {users.data && (
        <Metrics
          items={[
            ["Admins", usersList.filter((u) => u.role === "ADMIN").length],
            ["Operators", usersList.filter((u) => u.role === "OPERATOR").length],
            ["Viewers", usersList.filter((u) => u.role === "VIEWER").length],
          ]}
        />
      )}
      <div className="op-admin">
        <section className="op-table">
          <header>
            <h2>Users</h2>
          </header>
          <Rows
            columns={["Username", "Role"]}
            rows={usersList}
            empty={users.isLoading ? "Loading users…" : users.error ? "Users unavailable" : "No users."}
            render={(u) => [
              <div className="op-account">{u.username}</div>,
              <span className="op-label">{u.role.toLowerCase()}</span>,
            ]}
          />
        </section>
        <section className="op-table">
          <header>
            <h2>Audit log</h2>
            <div className="op-search">
              <Search />
              <input
                type="search"
                placeholder="Search activity"
                aria-label="Search audit log"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  setPage(0)
                }}
              />
            </div>
          </header>
          <Rows
            columns={["Time", "Actor", "Action"]}
            rows={log.slice(page * pageSize, (page + 1) * pageSize)}
            empty={
              audit.isLoading
                ? "Loading activity…"
                : audit.error
                  ? "Activity unavailable"
                  : query
                    ? "No matching activity."
                    : "No changes recorded."
            }
            render={(r) => [date(r.ts), <strong>{r.actor}</strong>, r.action]}
          />
          {log.length > pageSize && (
            <footer className="op-page">
              <span>
                {page * pageSize + 1}–{Math.min(log.length, (page + 1) * pageSize)} of {log.length}
              </span>
              <div>
                <button aria-label="Previous page" disabled={!page} onClick={() => setPage(page - 1)}>
                  <ChevronLeft />
                </button>
                <button
                  aria-label="Next page"
                  disabled={(page + 1) * pageSize >= log.length}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            </footer>
          )}
        </section>
      </div>
      {creating && (
        <Modal title="Add user" close={() => setCreating(false)}>
          <Submit
            title="Create user"
            action={async (data) => {
              await post("/users", Object.fromEntries(data))
              setCreating(false)
            }}
          >
            <label>
              Username
              <input required name="username" pattern="[a-zA-Z0-9_.\-]+" maxLength={64} autoComplete="off" />
            </label>
            <label>
              Password
              <input
                required
                name="password"
                type="password"
                minLength={12}
                maxLength={72}
                autoComplete="new-password"
              />
            </label>
            <label>
              Role
              <select name="role">
                <option value="VIEWER">Viewer · Read only</option>
                <option value="OPERATOR">Operator · Manage devices and models</option>
                <option value="ADMIN">Admin · Manage users and access</option>
              </select>
            </label>
          </Submit>
        </Modal>
      )}
    </>
  )
}
