import { FormEvent, useState } from "react";
import { api } from "./api";

export default function AuthPage({ onAuth }: { onAuth: (token: string) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const { token } = await (mode === "login" ? api.login : api.register)(email, password);
      onAuth(token);
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <main className="auth">
      <form className="auth-card" onSubmit={submit}>
        <h1>Planboard</h1>
        <p className="muted">Plan a room, an outfit, or anything else that fits into zones.</p>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" type="submit">{mode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "Need an account? Create one" : "Have an account? Sign in"}
        </button>
        <button type="button" className="link" onClick={() => { setEmail("demo@example.com"); setPassword("demo1234"); setMode("login"); }}>
          Fill in the demo account
        </button>
      </form>
    </main>
  );
}
