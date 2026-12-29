import { useEffect, useState } from "react"
import { QueryClient, useQuery } from "@tanstack/react-query"

export type Role = "ADMIN" | "OPERATOR" | "VIEWER"
export type Session = { token: string; username: string; role: Role }
export type Metric = {
  id: string
  name: string
  board: string
  processors: string[]
  temperature: number
  power: number
  utilization: number
  queue: number
  p50: number
  p95: number
  p99: number
  misses: number
  crashes: number
  decision: string
  ts: number
}
export type Device = Metric & { online: boolean; fault: string }
export type Incident = {
  id: string
  device: string
  ts: number
  type: string
  message: string
  active: boolean
}
export type Model = {
  id: string
  name: string
  version: number
  processor: string
  accuracy: number
  latency: number
  energy: number
  sha256: string
}
export type Deployment = {
  id: string
  modelId: string
  devices: string[]
  status: string
  progress: number
  ts: number
}
export type Benchmark = Pick<Metric, "p50" | "p95" | "p99" | "ts" | "power"> & {
  id: string
  device: string
  samples: number
}
export type Estimate = { processor: string; variant: string; latency: number; decision: string }
type Collections = {
  "/devices": Device
  "/models": Model
  "/alerts": Incident
  "/benchmarks": Benchmark
  "/deployments": Deployment
  "/audit": { ts: number; actor: string; action: string }
  "/users": Pick<Session, "username" | "role">
  [key: `/metrics?device=${string}`]: Metric
}
const base = "/api/v1"
export const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
})
let session: Session | null = null
export function changeSession(next: Session | null) {
  session = next
  client.clear()
  window.dispatchEvent(new Event("session"))
}
export function useSession() {
  const [value, set] = useState(session)
  useEffect(() => {
    const update = () => set(session)
    window.addEventListener("session", update)
    return () => window.removeEventListener("session", update)
  }, [])
  return value
}

async function request(path: string, options?: RequestInit) {
  const current = session
  const headers = new Headers(options?.headers)
  if (current) headers.set("Authorization", "Bearer " + current.token)
  const response = await fetch(base + path, { ...options, headers })
  if (!response.ok) {
    if (response.status === 401 && current && current === session) changeSession(null)
    const body = await response.json().catch(() => null)
    throw new Error(body?.message || "Request failed (" + response.status + ")")
  }
  return response
}
export async function post<T = unknown>(path: string, body: object = {}): Promise<T> {
  const response = await request(path, {
    method: "POST",
    ...(body instanceof FormData
      ? { body }
      : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  })
  if (path !== "/auth") void client.invalidateQueries()
  return response.status === 204 ? (undefined as T) : response.json()
}
export function useRows<K extends keyof Collections>(path: K, interval = 10000) {
  return useQuery<Collections[K][]>({
    queryKey: [path],
    queryFn: async ({ signal }) => (await request(path, { signal })).json(),
    refetchInterval: interval,
  })
}
export async function downloadReport(id: string) {
  const url = URL.createObjectURL(
    await (await request("/benchmarks/" + encodeURIComponent(id) + "/report")).blob(),
  )
  const link = document.createElement("a")
  link.href = url
  link.download = "benchmark-" + id + ".json"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// The browser EventSource API cannot carry a bearer header. Never put the JWT in a URL.
export async function consume(stream: ReadableStream<Uint8Array>, onMessage: (device: Device) => void) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let pending = ""
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      const frames = (pending + decoder.decode(value, { stream: true })).split(/\r?\n\r?\n/)
      pending = frames.pop()!
      for (const frame of frames) {
        const data = frame
          .split(/\r?\n/)
          .filter((s) => s.startsWith("data:"))
          .map((s) => s.slice(5))
          .join("\n")
        if (data.trim()) onMessage(JSON.parse(data))
      }
    }
  } finally {
    await reader.cancel()
  }
}

export function useLive() {
  const [live, setLive] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function connect() {
      try {
        const res = await request("/stream", { signal: controller.signal })
        if (!res.body) throw new Error("No stream")
        setLive(true)
        await consume(res.body, (d) => {
          if (controller.signal.aborted || !d.id) return
          client.setQueryData<Device[]>(["/devices"], (rows) => {
            if (!rows) return rows
            if (!rows.some((row) => row.id === d.id)) return [...rows, d]
            return rows.map((row) => (row.id === d.id && row.ts <= d.ts ? { ...row, ...d } : row))
          })
          client.setQueryData<Metric[]>(["/metrics?device=" + encodeURIComponent(d.id)], (rows) =>
            rows && (!rows.length || d.ts > rows[rows.length - 1].ts) ? [...rows.slice(-179), d] : rows,
          )
        })
      } catch {
        /* Polling remains active between connections. */
      }
      if (!controller.signal.aborted) {
        setLive(false)
        timer = setTimeout(connect, 3000)
      }
    }
    void connect()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [])
  return live
}
