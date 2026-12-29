import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { AlertCircle, LoaderCircle, X } from "lucide-react"
import type { Device } from "./api"

export const fmt = (value: number | undefined, unit = "") =>
  Number.isFinite(value) ? Number(value!.toFixed(2)) + unit : "—"
export const date = (ts: number) =>
  ts
    ? new Date(ts).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "Awaiting data"
export const field = (data: FormData, key: string) => String(data.get(key) || "")
export const go = (path: string) => {
  window.location.hash = path
}
export function Message({ error }: { error: unknown }) {
  return error ? (
    <p className="error" role="alert">
      <AlertCircle size={16} />
      {error instanceof Error ? error.message : String(error)}
    </p>
  ) : null
}

export function Submit({
  title,
  children,
  action,
  disabled = false,
}: {
  title: string
  children: ReactNode
  action: (data: FormData) => Promise<void>
  disabled?: boolean
}) {
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action(new FormData(e.currentTarget))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      {children}
      <Message error={error} />
      <button className="primary" type="submit" disabled={busy || disabled}>
        {busy && <LoaderCircle className="spin" />}
        {title}
      </button>
    </form>
  )
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
export function Status({ online }: { online: boolean }) {
  return <span className={"badge " + (online ? "green" : "")}>{online ? "Online" : "Offline"}</span>
}
export function SelectDevice({ devices }: { devices: Device[] }) {
  return (
    <label>
      Device
      <select name="device" required>
        <option value="">Choose a device</option>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name} · {d.id}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Rows<T>({
  rows,
  columns,
  render,
  empty = "No entries yet.",
}: {
  rows: T[]
  columns: string[]
  render: (row: T, index: number) => ReactNode[]
  empty?: string
}) {
  return (
    <div className="table">
      {!rows.length ? (
        <Empty>{empty}</Empty>
      ) : (
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {render(r, i).map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
