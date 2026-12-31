import { useState } from "react"
import { Search, Undo2 } from "lucide-react"
import { Metrics, Tabs, Blank } from "./Operations"
import {
  CartesianGrid,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  ZAxis,
} from "recharts"
import { type Device, type Model, type Deployment, post, useRows } from "./api"
import { date, fmt, Message, Modal, Rows, Submit, go, Empty } from "./ui"

function ModelChart({ models }: { models: Model[] }) {
  const [axis, setAxis] = useState<"latency" | "energy">("latency")
  const leaders = [...models].sort((a, b) => a[axis] - b[axis]).slice(0, 5)
  const unit = axis === "latency" ? " ms" : " mJ"
  return (
    <section className="op-pair">
      <article className="op-panel">
        <header>
          <h3>Accuracy vs. {axis}</h3>
          <select
            value={axis}
            aria-label="Chart metric"
            onChange={(e) => setAxis(e.target.value === "energy" ? "energy" : "latency")}
          >
            <option value="latency">Latency (ms)</option>
            <option value="energy">Energy (mJ)</option>
          </select>
        </header>
        <ResponsiveContainer width="100%" height={190}>
          <ScatterChart margin={{ top: 16, right: 24, left: 0, bottom: 8 }}>
            <CartesianGrid stroke="#d9dfdc" strokeDasharray="4" />
            <XAxis
              dataKey={axis}
              name={axis}
              type="number"
              unit={axis === "latency" ? " ms" : " mJ"}
              tick={{ fontSize: 13, fill: "#565f5b" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              dataKey="percent"
              name="Accuracy"
              type="number"
              unit="%"
              domain={[(low: number) => Math.max(0, Math.floor(low / 10) * 10 - 10), 100]}
              tick={{ fontSize: 13, fill: "#565f5b" }}
              tickLine={false}
              axisLine={false}
            />
            <ZAxis dataKey="label" name="Variant" type="category" range={[90, 90]} />
            <Tooltip cursor={{ strokeDasharray: "4" }} />
            <Scatter
              data={models.map((m) => ({
                ...m,
                percent: +(m.accuracy * 100).toFixed(2),
                label: m.name + " v" + m.version + " · " + m.processor,
              }))}
              fill="#087954"
              isAnimationActive={false}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </article>
      <article className="op-panel">
        <header>
          <h3>Lowest {axis}</h3>
          <small>
            {leaders.length} of {models.length} variants
          </small>
        </header>
        <div className="op-leaders">
          {leaders.map((m) => (
            <div key={m.id}>
              <header>
                <strong>
                  {m.name} v{m.version} · {m.processor}
                </strong>
                <span>{fmt(m[axis], unit)}</span>
              </header>
              <div className="op-track">
                <span style={{ width: (100 * m[axis]) / (leaders[leaders.length - 1][axis] || 1) + "%" }} />
              </div>
            </div>
          ))}
        </div>
      </article>
    </section>
  )
}

export function Models({ operate }: { operate: boolean }) {
  const [upload, setUpload] = useState(false)
  const models = useRows("/models")
  const [query, search] = useState("")
  const [processor, filter] = useState("All")
  const all = models.data || []
  const processors = Array.from(new Set(all.map((m) => m.processor)))
  const variants = all.filter(
    (m) =>
      (processor === "All" || m.processor === processor) &&
      [m.name, "v" + m.version, m.sha256].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <header>
        <div>
          <h1>Models</h1>
        </div>
        {operate && (
          <button className="primary" onClick={() => setUpload(true)}>
            Upload model
          </button>
        )}
      </header>
      <Message error={models.error} />
      {!!all.length && (
        <>
          <div className="op-tools">
            <Tabs items={["All", ...processors]} selected={processor} choose={filter} />
            <div className="op-search">
              <Search />
              <input
                aria-label="Search variants"
                type="search"
                placeholder="Name, version or SHA-256"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
          </div>
          <Metrics
            items={[
              ["Models", new Set(variants.map((m) => m.name)).size],
              ["Variants", variants.length],
              [
                "Best accuracy",
                variants.length ? fmt(Math.max(...variants.map((m) => m.accuracy)) * 100, "%") : "—",
              ],
            ]}
          />
        </>
      )}
      {!!variants.length && <ModelChart models={variants} />}
      <section className="op-table">
        <header>
          <h2>Variant registry</h2>
          {variants.length !== all.length && (
            <button
              className="link"
              onClick={() => {
                search("")
                filter("All")
              }}
            >
              Clear filters
            </button>
          )}
        </header>
        {!all.length ? (
          <Blank
            title={
              models.isLoading
                ? "Loading variants…"
                : models.error
                  ? "Registry unavailable"
                  : "No variants registered"
            }
            hint={
              operate
                ? "Upload an ONNX, HEF, TensorRT, BIN or TFLite file with a measured profile."
                : "A registered model will appear here with its performance profile."
            }
          />
        ) : (
          <Rows
            rows={variants}
            empty="No variants match these filters."
            columns={[
              "Model",
              "Target",
              "Accuracy",
              "Latency",
              "Energy",
              "SHA-256",
              ...(operate ? ["Action"] : []),
            ]}
            render={(m) => [
              <strong>
                {m.name} · v{m.version}
              </strong>,
              m.processor,
              fmt(m.accuracy * 100, "%"),
              fmt(m.latency, " ms"),
              fmt(m.energy, " mJ"),
              <details>
                <summary>{m.sha256.slice(0, 8)}…</summary>
                <code>{m.sha256}</code>
              </details>,
              ...(operate
                ? [
                    <button
                      className="link"
                      aria-label={"Deploy " + m.name + " v" + m.version + " on " + m.processor}
                      onClick={() => go("/deployments/" + encodeURIComponent(m.id))}
                    >
                      Deploy
                    </button>,
                  ]
                : []),
            ]}
          />
        )}
      </section>
      {upload && (
        <Modal title="Upload model" close={() => setUpload(false)}>
          <Submit
            title="Register variant"
            action={async (data) => {
              if (!(data.get("file") as File).size) throw new Error("Choose a non-empty model file.")
              if ((data.get("file") as File).size > 100 * 1024 * 1024)
                throw new Error("The maximum artifact size is 100 MB.")
              await post("/models", data)
              setUpload(false)
            }}
          >
            <label>
              Model name
              <input
                required
                name="name"
                pattern="[a-zA-Z0-9_.\-]+"
                maxLength={64}
                placeholder="zone-detector"
              />
            </label>
            <div className="cols">
              <label>
                Version
                <input required name="version" type="number" min="1" defaultValue={1} />
              </label>
              <label>
                Target processor
                <select name="processor">
                  <option>CPU</option>
                  <option>GPU</option>
                  <option>NPU</option>
                  <option>Cortex-M55</option>
                  <option>Neural-ART</option>
                </select>
              </label>
              <label>
                Accuracy (0–1)
                <input required name="accuracy" type="number" min="0" max="1" step="any" />
              </label>
              <label>
                Latency (ms)
                <input required name="latency" type="number" min="0" step="any" />
              </label>
              <label>
                Energy (mJ)
                <input required name="energy" type="number" min="0" step="any" />
              </label>
            </div>
            <label>
              Artifact (up to 100 MB)
              <input required type="file" name="file" accept=".onnx,.hef,.engine,.bin,.tflite" />
            </label>
            <p>ONNX, HEF, TensorRT engine, BIN or TensorFlow Lite.</p>
          </Submit>
        </Modal>
      )}
    </>
  )
}

function Rollout({
  devices,
  models,
  initial,
  close,
}: {
  devices: Device[]
  models: Model[]
  initial: string
  close: () => void
}) {
  const [modelId, setModel] = useState(initial)
  const [selected, setSelected] = useState<string[]>([])
  const [review, setReview] = useState(false)
  const model = models.find((m) => m.id === modelId)
  const unavailable = selected.filter(
    (id) => !devices.find((d) => d.id === id)?.processors.includes(model?.processor || ""),
  )
  const offline = selected.filter((id) => !devices.find((d) => d.id === id)?.online)
  return (
    <Modal title={review ? "Review rollout" : "New deployment"} close={close}>
      {!models.length || !devices.length ? (
        <Empty>Register a model and enroll a device to start.</Empty>
      ) : review ? (
        <Submit
          title="Start rollout"
          disabled={!model || !!unavailable.length}
          action={async () => {
            await post("/deployments", { modelId, devices: selected })
            close()
          }}
        >
          <p>
            {model?.name} · v{model?.version} · {model?.processor}
          </p>
          <p>
            Canary device <b>{selected[0]}</b>
          </p>
          {selected.length > 1 && <p>After the health check · {selected.slice(1).join(", ")}</p>}
          {unavailable.length ? (
            <p role="alert">Remove incompatible devices before deployment. Check {unavailable.join(", ")}.</p>
          ) : (
            !!offline.length && (
              <p role="status">
                Offline targets ({offline.join(", ")}) must reconnect within the two-minute health check.
              </p>
            )
          )}
          <button type="button" onClick={() => setReview(false)}>
            Edit targets
          </button>
        </Submit>
      ) : (
        <Submit
          title="Review rollout"
          disabled={!model || !selected.length}
          action={async () => setReview(true)}
        >
          <label>
            Variant
            <select
              required
              value={modelId}
              onChange={(e) => {
                setModel(e.target.value)
                setSelected([])
              }}
            >
              <option value="">Choose a variant</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · v{m.version} · {m.processor}
                </option>
              ))}
            </select>
          </label>
          <p>The first device tests the variant. Other devices wait for it to pass.</p>
          <div className="choices">
            {devices.map((d) => (
              <label className="choice" key={d.id}>
                <input
                  type="checkbox"
                  disabled={!model || !d.processors?.includes(model.processor)}
                  checked={selected.includes(d.id)}
                  onChange={(e) =>
                    setSelected(e.target.checked ? [...selected, d.id] : selected.filter((id) => id !== d.id))
                  }
                />
                {d.name} · {d.id} {!d.online ? "· Offline" : ""}{" "}
                {model && !d.processors?.includes(model.processor) && <span>(incompatible)</span>}{" "}
                {selected[0] === d.id && <b>Canary</b>}
              </label>
            ))}
          </div>
        </Submit>
      )}
    </Modal>
  )
}

export function Deployments({
  operate,
  devices,
  initial,
}: {
  operate: boolean
  devices: Device[]
  initial: string
}) {
  const models = useRows("/models")
  const runs = useRows("/deployments", 3000)
  const [deploy, setDeploy] = useState(!!initial)
  const [rollback, setRollback] = useState<Deployment>()
  const [group, setGroup] = useState("All")
  const entries = runs.data || []
  const category = (r: Deployment) =>
    r.status === "HEALTHY" ? "Healthy" : r.status.includes("ROLL") ? "Rollbacks" : "In progress"
  const filtered = entries.filter((r) => group === "All" || group === category(r))
  function name(id: string) {
    const m = models.data?.find((m) => m.id === id)
    return m ? m.name + " v" + m.version + " · " + m.processor : id
  }
  return (
    <>
      <header>
        <div>
          <h1>Deployments</h1>
        </div>
        {operate && (
          <button className="primary" onClick={() => setDeploy(true)}>
            New deployment
          </button>
        )}
      </header>
      <Message error={models.error || runs.error} />
      {!!entries.length && (
        <Metrics
          items={[
            ["In progress", entries.filter((r) => category(r) === "In progress").length],
            ["Healthy", entries.filter((r) => category(r) === "Healthy").length],
            ["Rollbacks", entries.filter((r) => category(r) === "Rollbacks").length],
          ]}
        />
      )}
      <section className="op-table">
        <header>
          <h2>Deployment history</h2>
          {!!runs.dataUpdatedAt && (
            <small>
              {filtered.length} of {entries.length} · Updated {date(runs.dataUpdatedAt)}
            </small>
          )}
        </header>
        {!!entries.length && (
          <Tabs items={["All", "In progress", "Healthy", "Rollbacks"]} selected={group} choose={setGroup} />
        )}
        {!entries.length ? (
          <Blank
            title={
              runs.isLoading
                ? "Loading deployments…"
                : runs.error
                  ? "History unavailable"
                  : "No deployments yet"
            }
            hint={
              models.data?.length
                ? "Select a variant and a compatible canary device to start a rollout."
                : "Register a model before deploying it to a device."
            }
          >
            {operate && !models.data?.length && <button onClick={() => go("/models")}>View models</button>}
          </Blank>
        ) : (
          <Rows
            rows={filtered}
            empty="No deployments in this group."
            columns={["Model", "Devices", "Status", "Progress", "Created", ...(operate ? ["Action"] : [])]}
            render={(r) => [
              <div>
                <strong>{name(r.modelId)}</strong>
                <small>Canary · {r.devices[0]}</small>
              </div>,
              <details>
                <summary>
                  {r.devices.length} {r.devices.length === 1 ? "device" : "devices"}
                </summary>
                {r.devices.map((id, index) => (
                  <div key={id}>
                    <a href={"#/devices/" + encodeURIComponent(id)}>{id}</a>
                    {index === 0 ? " · Canary" : ""}
                  </div>
                ))}
              </details>,
              <span
                className={
                  "op-state " +
                  (r.status === "HEALTHY" ? "op-low" : r.status.includes("ROLL") ? "op-high" : "")
                }
              >
                {r.status.toLowerCase().replaceAll("_", " ")}
              </span>,
              <div>
                {fmt(r.progress, "%")}
                <progress aria-label="Rollout progress" value={r.progress} max={100} />
              </div>,
              date(r.ts),
              ...(operate
                ? [
                    <button disabled={r.status.includes("ROLL")} onClick={() => setRollback(r)}>
                      <Undo2 />
                      Rollback
                    </button>,
                  ]
                : []),
            ]}
          />
        )}
      </section>
      {operate && deploy && (
        <Rollout
          devices={devices}
          models={models.data || []}
          initial={initial}
          close={() => {
            setDeploy(false)
            go("/deployments")
          }}
        />
      )}
      {rollback && (
        <Modal title="Roll back deployment?" close={() => setRollback(undefined)}>
          <Submit
            title="Confirm rollback"
            action={async () => {
              await post("/deployments/" + encodeURIComponent(rollback.id) + "/rollback")
              setRollback(undefined)
            }}
          >
            <p>
              Restore the previous version of {name(rollback.modelId)} on {rollback.devices.join(", ")}.
            </p>
          </Submit>
        </Modal>
      )}
    </>
  )
}
