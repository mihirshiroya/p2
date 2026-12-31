import { useState } from "react"
import { Eye, EyeOff, KeyRound, UserRound } from "lucide-react"
import { changeSession, post, type Session } from "./api"
import { Brand } from "./Brand"
import { Submit } from "./ui"
import "./signin.css"

function Landscape() {
  return (
    <section className="login-landscape" aria-label="Fleet operations">
      <div className="login-intro">
        <span>Edge AI platform</span>
        <h2>Fleet operations</h2>
        <p>Monitor devices, manage models and coordinate inference across your edge network.</p>
      </div>
      <svg className="login-network" viewBox="0 0 700 480" preserveAspectRatio="none" aria-hidden fill="none">
        <defs>
          <linearGradient id="wave-ink" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#e2ffa6" />
            <stop offset="1" stopColor="#82ab64" stopOpacity="0.08" />
          </linearGradient>
        </defs>
        <g stroke="url(#wave-ink)" strokeWidth="1.4">
          {Array.from({ length: 72 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${185 + i * 3} C 160 ${-145 + i * 9} 250 ${502 - i * 5} 402 ${239 + i * 3} S 605 ${7 + i * 6} 732 ${132 + i * 3}`}
            />
          ))}
        </g>
      </svg>
    </section>
  )
}

export function SignIn() {
  const [show, setShow] = useState(false)
  return (
    <main className="login-page">
      <section className="login-access">
        <Brand />
        <div className="login-fields">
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
              <span className="login-input">
                <UserRound aria-hidden />
                <input required name="username" autoComplete="username" placeholder="Enter your username" />
              </span>
            </label>
            <label htmlFor="login-password">Password</label>
            <span className="login-input login-password">
              <KeyRound aria-hidden />
              <input
                id="login-password"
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
          </Submit>
        </div>
      </section>
      <Landscape />
    </main>
  )
}
