import { describe, expect, it } from "vitest"
import { consume, type Device } from "./api"
import { fmt } from "./ui"

describe("telemetry stream", () => {
  it("keeps event boundaries and split UTF-8 characters across chunks", async () => {
    const payload =
      ':connected\n\ndata: {"id":"nœud","temperature":60}\r\n\r\ndata: {"id":"b",\ndata:"temperature":62}\n\n'
    const bytes = new TextEncoder().encode(payload)
    const result: Device[] = []
    await consume(
      new ReadableStream({
        start(controller) {
          for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
          controller.close()
        },
      }),
      (device) => result.push(device),
    )
    expect(result).toEqual([
      { id: "nœud", temperature: 60 },
      { id: "b", temperature: 62 },
    ])
  })

  it("rejects malformed updates instead of modifying the cache", async () => {
    const seen: Device[] = []
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("data: not-json\n\n"))
      },
    })
    await expect(consume(source, (d) => seen.push(d))).rejects.toThrow()
    expect(seen).toHaveLength(0)
  })

  it("distinguishes unavailable readings from zero", () => {
    expect(fmt(undefined, " W")).toBe("—")
    expect(fmt(0, " W")).toBe("0 W")
    expect(fmt(1.127, " ms")).toBe("1.13 ms")
  })
})
