import "./style.css"
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import {
  Bell,
  Boxes,
  ChartNoAxesColumn,
  ChevronRight,
  PanelLeft,
  FlaskConical,
  LayoutGrid,
  LogOut,
  Menu,
  Radio,
  Rocket,
  Settings2,
  SquareActivity,
  X,
} from "lucide-react"
import { changeSession, client, useLive, useRows, useSession, type Session } from "./api"
import { Mark } from "./Brand"
import { SignIn } from "./SignIn"
import { Jump } from "./Jump"
import { Alerts, Detail, Fleet } from "./Fleet"
import { Deployments, Models } from "./Models"
import { Admin, Benchmarks, Playground, Simulator } from "./Operations"
import { Empty, Message } from "./ui"
import "./shell.css"

const links = [
  ["fleet", "Fleet", LayoutGrid],
  ["alerts", "Alerts", Bell],
  ["models", "Models", Boxes],
  ["deployments", "Deployments", Rocket],
  ["benchmarks", "Benchmarks", ChartNoAxesColumn],
  ["playground", "Playground", FlaskConical],
  ["simulator", "Simulator", SquareActivity],
  ["admin", "Administration", Settings2],
] as const
function Console({ session }: { session: Session }) {
  const [route, setRoute] = useState(window.location.hash)
  const [compact, setCompact] = useState(false)
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    const update = () => {
      setRoute(window.location.hash)
      setMenu(false)
      document.querySelector(".workspace main")?.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", update)
    return () => window.removeEventListener("hashchange", update)
  }, [])
  useEffect(() => {
    if (!menu) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setMenu(false)
    }
    window.addEventListener("keydown", dismiss)
    return () => window.removeEventListener("keydown", dismiss)
  }, [menu])
  const live = useLive()
  const fleet = useRows("/devices", 5000)
  const incidents = useRows("/alerts", 4000)
  const devices = fleet.data || []
  const alerts = incidents.data || []
  const active = alerts.filter((a) => a.active).length
  const [, path, raw = ""] = route.split("/")
  let id = ""
  try {
    id = decodeURIComponent(raw)
  } catch {
    /* Ignore malformed fragments. */
  }
  const admin = session.role === "ADMIN"
  const operate = admin || session.role === "OPERATOR"
  const visible = links.filter(([key]) => {
    if (key === "admin") return admin
    if (key === "simulator" || key === "playground") return operate
    return true
  })
  const selected = visible.find(([key]) => key === path) || visible[0]
  const target = path === "devices" ? devices.find((d) => d.id === id) : undefined
  function content() {
    if (path === "devices")
      return target ? (
        <Detail device={target} />
      ) : (
        <Empty>{fleet.isLoading ? "Connecting…" : "Device not found."}</Empty>
      )
    switch (selected[0]) {
      case "alerts":
        return (
          <>
            <header>
              <div>
                <h1>Alerts</h1>
                <p>Active and resolved incidents across the fleet.</p>
              </div>
            </header>
            <Alerts alerts={alerts} />
          </>
        )
      case "models":
        return <Models operate={operate} />
      case "deployments":
        return <Deployments key={id} initial={id} operate={operate} devices={devices} />
      case "benchmarks":
        return <Benchmarks operate={operate} devices={devices} />
      case "playground":
        return <Playground devices={devices} />
      case "simulator":
        return <Simulator devices={devices} />
      case "admin":
        return <Admin />
      default:
        return <Fleet admin={admin} devices={devices} alerts={alerts} />
    }
  }
  return (
    <div className={"shell" + (compact ? " compact" : "")}>
      <div className="bar">
        <button className="icon collapse" title="Toggle sidebar" aria-label="Toggle sidebar"
          aria-expanded={!compact} onClick={() => setCompact(!compact)}>
          <PanelLeft />
        </button>
        <button className="icon mobile" onClick={() => setMenu(true)} aria-label="Open menu">
          <Menu />
        </button>
        <a href="#/fleet" className="crumb">
          {target ? "Fleet" : "Workspace"}
        </a>
        <ChevronRight className="slash" />
        <strong>{target?.name || selected[1]}</strong>
        <Jump pages={visible} devices={devices} />
        <span
          title={live ? "Connected to telemetry stream" : "Checking telemetry periodically"}
          className={"connection " + (live ? "green" : "")}
        >
          <Radio />
          {live ? "Live" : "Polling"}
        </span>
        <a className="icon" href="#/alerts" aria-label={"Alerts (" + active + ")"}>
          <Bell />
          {active > 0 && <b />}
        </a>
      </div>
      {menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Dismiss menu" />}
      <aside className={menu ? "open" : ""}>
        <header>
          <a href="#/fleet" aria-label="EdgeFabric home" onClick={() => setMenu(false)}>
            <Mark size={32} /><span>EdgeFabric</span>
          </a>
          <button className="icon mobile" onClick={() => setMenu(false)} aria-label="Close menu">
            <X />
          </button>
        </header>
        <nav>
          {visible.map(([key, label, Icon]) => (
            <div key={key}>
              {key === "models" && <small>Model management</small>}
              {key === "benchmarks" && <small>Developer tools</small>}
              {key === "admin" && <small>System</small>}
              <a
                href={"#/" + key}
                aria-label={label}
                title={label}
                aria-current={selected[0] === key ? "page" : undefined}
                onClick={() => setMenu(false)}
              >
                <Icon />
                <span>{label}</span>
                {key === "alerts" && active > 0 && <em>{active}</em>}
              </a>
            </div>
          ))}
        </nav>
        <footer>
          <span className="avatar">{session.username.charAt(0).toUpperCase()}</span>
          <div>
            <strong>{session.username}</strong>
            <small>{session.role.toLowerCase()}</small>
          </div>
          <button className="icon" aria-label="Sign out" title="Sign out" onClick={() => changeSession(null)}>
            <LogOut />
          </button>
        </footer>
      </aside>
      <div className="workspace">
        <main>
          <Message error={fleet.error || incidents.error} />
          {content()}
        </main>
      </div>
    </div>
  )
}

function App() {
  const session = useSession()
  return session ? <Console session={session} /> : <SignIn />
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <App />
  </QueryClientProvider>,
)
