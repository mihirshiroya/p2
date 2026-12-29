import { useState } from "react"
import { Download, Play, UserPlus } from "lucide-react"
import { type Device, type Benchmark, type Estimate, useRows, downloadReport, post } from "./api"
import { date, Empty, field, fmt, Message, Modal, Rows, SelectDevice, Submit } from "./ui"

function title(run: Benchmark) {
  return run.device + " · " + date(run.ts)
}
function Compare({ runs }: { runs: Benchmark[] }) {
  const [left, setLeft] = useState(runs[1].id)
  const [right, setRight] = useState(runs[0].id)
  const a = runs.find((r) => r.id === left)
  const b = runs.find((r) => r.id === right)
  return (
    <article>
      <h3>Compare runs</h3>
      <section className="pair">
        <label>
          Baseline
          <select value={left} onChange={(e) => setLeft(e.target.value)}>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {title(r)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Candidate
          <select value={right} onChange={(e) => setRight(e.target.value)}>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {title(r)}
              </option>
            ))}
          </select>
        </label>
      </section>
      {a && b && a.id !== b.id ? (
        <Rows
          rows={["p50", "p95", "p99", "power"] as const}
          columns={["Metric", "Baseline", "Candidate", "Difference"]}
          render={(k) => {
            const unit = k === "power" ? " W" : " ms"
            return [k, fmt(a[k], unit), fmt(b[k], unit), fmt(b[k] - a[k], unit)]
          }}
        />
      ) : (
        <p>Select two different runs.</p>
      )}
    </article>
  )
}
export function Benchmarks({ devices, operate }: { devices: Device[]; operate: boolean }) {
  const runs = useRows("/benchmarks")
  const [launch, setLaunch] = useState(false)
  const [error, setError] = useState<unknown>()
  return (
    <>
      <header>
        <div>
          <h1>Benchmarks</h1>
          <p>Compare averages of device-reported latency percentiles and power.</p>
        </div>
        {operate && (
          <button className="primary" onClick={() => setLaunch(true)}>
            <Play />
            Run benchmark
          </button>
        )}
      </header>
      <Message error={runs.error || error} />
      {runs.data && runs.data.length > 1 && <Compare runs={runs.data} />}
      <h2>Run history</h2>
      <Rows
        rows={runs.data || []}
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
      {launch && (
        <Modal title="Run benchmark" close={() => setLaunch(false)}>
          <Submit
            title="Create report"
            action={async (data) => {
              await post("/benchmarks", { device: field(data, "device") })
              setLaunch(false)
            }}
          >
            <SelectDevice devices={devices} />
          </Submit>
        </Modal>
      )}
    </>
  )
}

export function Playground({ devices }: { devices: Device[] }) {
  const [estimate, set] = useState<Estimate>()
  return (
    <>
      <header>
        <div>
          <h1>Playground</h1>
          <p>Estimate placement for a test image. Results are simulated.</p>
        </div>
      </header>
      <section className="pair">
        <article>
          <Submit
            title="Estimate placement"
            action={async (data) => {
              set(undefined)
              if ((data.get("file") as File).size > 5 * 1024 * 1024)
                throw new Error("The maximum file size is 5 MB.")
              set(await post<Estimate>("/playground", data))
            }}
          >
            <SelectDevice devices={devices} />
            <label>
              Test image (JPEG or PNG, up to 5 MB)
              <input type="file" name="file" required accept="image/jpeg,image/png" />
            </label>
          </Submit>
        </article>
        <article>
          <h3>Scheduling estimate</h3>
          {!estimate ? (
            <Empty>Waiting for a test image.</Empty>
          ) : (
            <dl>
              <dt>Processor</dt>
              <dd>{estimate.processor}</dd>
              <dt>Variant</dt>
              <dd>{estimate.variant}</dd>
              <dt>Latency</dt>
              <dd>{fmt(estimate.latency, " ms")}</dd>
              <dt>Decision</dt>
              <dd>{estimate.decision}</dd>
            </dl>
          )}
        </article>
      </section>
    </>
  )
}
export function Simulator({ devices }: { devices: Device[] }) {
  const [target, setTarget] = useState<Device>()
  return (
    <>
      <header>
        <div>
          <h1>Simulator</h1>
          <p>Inject a fault on a simulated device or restore normal operation.</p>
        </div>
      </header>
      <Rows
        rows={devices}
        empty="Connect a simulator to inject faults."
        columns={["Device", "Board", "Fault", "Last reading", "Action"]}
        render={(d) => [
          <a href={"#/devices/" + encodeURIComponent(d.id)}>{d.name}</a>,
          d.board,
          d.fault || "normal",
          date(d.ts),
          <button onClick={() => setTarget(d)}>Change fault</button>,
        ]}
      />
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
                <option value="normal">Normal operation</option>
                <option value="heat">High temperature</option>
                <option value="load">Excess load</option>
                <option value="crash">Worker crash</option>
                <option value="offline">Network outage</option>
              </select>
            </label>
            <p>The simulator receives this setting on its next check-in.</p>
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
  return (
    <>
      <header>
        <div>
          <h1>Administration</h1>
          <p>Manage console access and review changes.</p>
        </div>
        <button className="primary" onClick={() => setCreating(true)}>
          <UserPlus />
          Add user
        </button>
      </header>
      <Message error={users.error || audit.error} />
      <h2>Users</h2>
      <Rows columns={["Username", "Role"]} rows={users.data || []} render={(u) => [u.username, u.role]} />
      <h2>Audit log</h2>
      <Rows
        columns={["Time", "Actor", "Action"]}
        rows={audit.data || []}
        render={(r) => [date(r.ts), r.actor, r.action]}
      />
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
                <option>VIEWER</option>
                <option>OPERATOR</option>
                <option>ADMIN</option>
              </select>
            </label>
          </Submit>
        </Modal>
      )}
    </>
  )
}
