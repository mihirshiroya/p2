import { useState, useEffect } from "react"
import { Search, CornerDownLeft, Cpu, type LucideIcon } from "lucide-react"
import { Modal } from "./ui"
import type { Device } from "./api"

export function Jump({
  pages,
  devices,
}: {
  pages: ReadonlyArray<readonly [string, string, LucideIcon]>
  devices: Device[]
}) {
  const [show, setShow] = useState(false)
  const [filter, setFilter] = useState("")
  const [index, setIndex] = useState(0)
  function toggle(open: boolean) {
    setShow(open)
    setFilter("")
    setIndex(0)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault()
        toggle(true)
      }
    }
    document.addEventListener("keydown", key)
    return () => document.removeEventListener("keydown", key)
  }, [])
  const matches = [
    ...pages.map(([key, name, Icon]) => ({ key, name, Icon, hint: "Page" })),
    ...devices.map((d) => ({
      key: "devices/" + encodeURIComponent(d.id),
      name: d.name,
      Icon: Cpu,
      hint: d.id + " · " + d.board,
    })),
  ].filter((m) => (m.name + " " + m.hint).toLowerCase().includes(filter.trim().toLowerCase()))
  const current = Math.max(0, Math.min(index, matches.length - 1))
  return (
    <>
      <button className="jump" aria-label="Search console" onClick={() => toggle(true)}>
        <Search />
        <span>Search devices or pages</span>
        <kbd>{navigator.platform.includes("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
      </button>
      {show && (
        <Modal title="Search console" close={() => toggle(false)}>
          <div className="finder">
            <input
              autoFocus
              aria-label="Search devices and pages"
              placeholder="Device name, ID or page"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                setIndex(0)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[current]) {
                  location.hash = "/" + matches[current].key
                  toggle(false)
                }
                if (matches.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
                  e.preventDefault()
                  const next = (current + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length
                  setIndex(next)
                  document.getElementById("result-" + next)?.scrollIntoView({ block: "nearest" })
                }
              }}
            />
            {matches.length === 0 && <p>No matching devices or pages</p>}
            {matches.map(({ key, Icon, name, hint }, i) => (
              <a
                key={key}
                id={"result-" + i}
                className={i === current ? "focused" : ""}
                href={"#/" + key}
                onClick={() => toggle(false)}
              >
                <Icon />
                <div>
                  {name}
                  <p>{hint}</p>
                </div>
                {i === current && <CornerDownLeft />}
              </a>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
