import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import {
  Bell,
  Boxes,
  ChartNoAxesColumn,
  ChevronRight,
  Eye,
  EyeOff,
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
import { changeSession, client, post, useLive, useRows, useSession, type Session } from "./api"
import { Brand, Assembly } from "./Brand"
import { Alerts, Detail, Fleet } from "./Fleet"
import { Deployments, Models } from "./Models"
import { Admin, Benchmarks, Playground, Simulator } from "./Operations"
import { Empty, Message, Submit } from "./ui"
import "@fontsource-variable/inter/index.css"
import "./style.css"

function SignIn() {
  const [show, setShow] = useState(false)
  return (
    <main className="signin">
      <section className="visual">
        <Brand />
        <Assembly />
        <div>
          <small>
            <Radio /> EDGE AI PLATFORM
          </small>
          <h1>Fleet operations</h1>
          <p>Monitor devices, manage models and coordinate inference across your edge network.</p>
        </div>
      </section>
      <section className="access">
        <div>
          <Brand />
          <h1>Sign in</h1>
          <p>Use your EdgeFabric account to open the console.</p>
          <Submit
            title="Sign in"
            action={async (data) => {
              changeSession(await post<Session>("/auth", Object.fromEntries(data)))
            }}
          >
            <label>
              Username
              <input required name="username" autoComplete="username" placeholder="Enter your username" />
            </label>
            <label>
              Password
              <span className="pass">
                <input
                  required
                  name="password"
                  autoComplete="current-password"
                  type={show ? "text" : "password"}
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  className="icon"
                  aria-label={(show ? "Hide" : "Show") + " password"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>
          </Submit>
        </div>
      </section>
    </main>
  )
}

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
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    const update = () => {
      setRoute(window.location.hash)
      setMenu(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", update)
    return () => window.removeEventListener("hashchange", update)
  }, [])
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
  const target = path === "devices" && devices.find((d) => d.id === id)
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
    <div className="shell">
      {menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Dismiss menu" />}
      <aside className={menu ? "open" : ""}>
        <header>
          <Brand />
          <button className="icon mobile" onClick={() => setMenu(false)} aria-label="Close menu">
            <X />
          </button>
        </header>
        <nav>
          {visible.map(([key, label, Icon], i) => (
            <div key={key}>
              {(i === 0 || i === 2 || i === 4 || key === "admin") && (
                <small>
                  {
                    { fleet: "Monitor", models: "Manage", benchmarks: "Tools", admin: "System" }[
                      key as "fleet" | "models" | "benchmarks" | "admin"
                    ]
                  }
                </small>
              )}
              <a
                href={"#/" + key}
                aria-current={selected[0] === key ? "page" : undefined}
                onClick={() => setMenu(false)}
              >
                <Icon />
                {label}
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
        <div className="bar">
          <button className="icon mobile" onClick={() => setMenu(true)} aria-label="Open menu">
            <Menu />
          </button>
          <span>Console</span>
          <ChevronRight />
          {selected[1]}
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
