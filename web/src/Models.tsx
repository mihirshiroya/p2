import { useState } from "react"
import { ArrowRight, PackagePlus, Rocket, Undo2 } from "lucide-react"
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
  return (
    <article>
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
      <ResponsiveContainer width="100%" height={245}>
        <ScatterChart margin={{ top: 16, right: 24, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#dde5f2" strokeDasharray="4" />
          <XAxis
            dataKey={axis}
            name={axis}
            type="number"
            unit={axis === "latency" ? " ms" : " mJ"}
            tick={{ fontSize: 11 }}
          />
          <YAxis
            dataKey="percent"
            name="Accuracy"
            type="number"
            unit="%"
            domain={[0, 100]}
            tick={{ fontSize: 11 }}
          />
          <ZAxis dataKey="label" name="Variant" type="category" range={[90, 90]} />
          <Tooltip cursor={{ strokeDasharray: "4" }} />
          <Scatter
            data={models.map((m) => ({
              ...m,
              percent: +(m.accuracy * 100).toFixed(2),
              label: m.name + " v" + m.version + " · " + m.processor,
            }))}
            fill="#326def"
            isAnimationActive={false}
          />
        </ScatterChart>
      </ResponsiveContainer>
    </article>
  )
}

export function Models({ operate }: { operate: boolean }) {
  const [upload, setUpload] = useState(false)
  const models = useRows("/models")
  return (
    <>
      <header>
        <div>
          <h1>Models</h1>
          <p>Compare variant profiles and register artifacts.</p>
        </div>
        {operate && (
          <button className="primary" onClick={() => setUpload(true)}>
            <PackagePlus />
            Upload model
          </button>
        )}
      </header>
      <Message error={models.error} />
      {!!models.data?.length && <ModelChart models={models.data} />}
      <h2>Variant registry</h2>
      <Rows
        rows={models.data || []}
        empty="No variants registered."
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
                <button className="link" onClick={() => go("/deployments/" + encodeURIComponent(m.id))}>
                  Deploy <ArrowRight />
                </button>,
              ]
            : []),
        ]}
      />
      {upload && (
        <Modal title="Upload model" close={() => setUpload(false)}>
          <Submit
            title="Register variant"
            action={async (data) => {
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
  return (
    <Modal title={review ? "Review rollout" : "New deployment"} close={close}>
      {!models.length || !devices.length ? (
        <Empty>Register a model and enroll a device to start.</Empty>
      ) : review ? (
        <Submit
          title="Start rollout"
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
          <p>The first device selected runs the canary.</p>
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
                {d.name} · {d.id}{" "}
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
  function name(id: string) {
    const m = models.data?.find((m) => m.id === id)
    return m ? m.name + " v" + m.version : id
  }
  return (
    <>
      <header>
        <div>
          <h1>Deployments</h1>
          <p>Stage a canary and follow the health checks.</p>
        </div>
        {operate && (
          <button className="primary" onClick={() => setDeploy(true)}>
            <Rocket />
            New deployment
          </button>
        )}
      </header>
      <Message error={models.error || runs.error} />
      <Rows
        rows={runs.data || []}
        empty="No deployments yet."
        columns={["Model", "Devices", "Status", "Progress", "Created", ...(operate ? ["Action"] : [])]}
        render={(r) => [
          name(r.modelId),
          r.devices.join(", "),
          <span
            className={
              "badge " + (r.status === "HEALTHY" ? "green" : r.status.includes("ROLL") ? "amber" : "")
            }
          >
            {r.status}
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
