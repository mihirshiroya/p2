import { useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { changeSession, post, type Session } from "./api"
import { Brand } from "./Brand"
import { Submit } from "./ui"
import "./signin.css"

function Wave() {
  return (
    <div className="login-wave" aria-hidden>
      <svg viewBox="0 0 700 620" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient id="wave-ink" x1="0" y1="0" x2=".1" y2="1">
            <stop stopColor="#f4ffce" />
            <stop offset=".6" stopColor="#c5edab" stopOpacity=".86" />
            <stop offset="1" stopColor="#77b890" stopOpacity=".05" />
          </linearGradient>
        </defs>
        <g stroke="url(#wave-ink)" strokeWidth="1.25">
          {Array.from({ length: 80 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${210 + i * 3.5} C 160 ${-180 + i * 12} 250 ${620 - i * 7} 402 ${260 + i * 3.7} S 605 ${-22 + i * 6} 732 ${110 + i * 3}`}
            />
          ))}
        </g>
      </svg>
    </div>
  )
}

export function SignIn() {
  const [show, setShow] = useState(false)
  return (
    <main className="login-page">
      <section className="login-access" aria-labelledby="login-title">
        <Brand />
        <div className="login-fields">
          <h1 id="login-title">Sign in</h1>
          <Submit
            title="Sign in"
            action={async (data) => {
              changeSession(await post<Session>("/auth", Object.fromEntries(data)))
            }}
          >
            <label>
              Username
              <input
                required
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Enter your username"
              />
            </label>
            <div className="login-secret">
              <label htmlFor="login-password">Password</label>
              <div>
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
                  aria-label={show ? "Hide password" : "Show password"}
                  aria-controls="login-password"
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </div>
          </Submit>
        </div>
      </section>
      <Wave />
    </main>
  )
}
