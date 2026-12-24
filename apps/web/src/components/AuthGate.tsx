import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";

interface AuthStatus {
  required: boolean;
  authenticated: boolean;
}

type GateState = "checking" | "ready" | "login" | "unavailable";

export function AuthGate({ children }: { children: ReactNode }) {
  const [gate, setGate] = useState<GateState>("checking");
  const [authRequired, setAuthRequired] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/status", { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error(`Authentication status request failed (${response.status})`);
      const status = await response.json() as AuthStatus;
      setAuthRequired(Boolean(status.required));
      setGate(!status.required || status.authenticated ? "ready" : "login");
      setError("");
    } catch {
      setGate("unavailable");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (gate !== "ready" || !authRequired) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authRequired, gate, refresh]);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? `Sign-in failed (${response.status})`);
      setToken("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    setGate("login");
  };

  if (gate === "ready") {
    return (
      <>
        {children}
        {authRequired && (
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Lock OpenCrew session"
            style={{
              position: "fixed",
              right: 14,
              bottom: 14,
              zIndex: 10000,
              border: "1px solid rgba(255,255,255,.18)",
              borderRadius: 999,
              padding: "7px 12px",
              color: "#e5e7eb",
              background: "rgba(12,14,24,.88)",
              font: "inherit",
              fontSize: 12,
              cursor: "pointer",
              backdropFilter: "blur(12px)",
            }}
          >
            Lock session
          </button>
        )}
      </>
    );
  }

  const statusText = gate === "checking"
    ? "Checking server access…"
    : gate === "unavailable"
      ? "OpenCrew could not verify access. Check the server connection and retry."
      : "This OpenCrew server requires an access token.";

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#080a12", color: "#f4f4f5" }}>
      <section style={{ width: "min(420px, 100%)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 24, padding: 28, background: "linear-gradient(145deg, rgba(22,25,39,.98), rgba(13,15,25,.98))", boxShadow: "0 24px 80px rgba(0,0,0,.4)" }}>
        <div style={{ color: "#fb7185", fontSize: 12, fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase" }}>OpenCrew · Secure access</div>
        <h1 style={{ margin: "12px 0 8px", fontSize: 26, letterSpacing: "-.03em" }}>Sign in to your workspace</h1>
        <p style={{ margin: "0 0 20px", color: "#a1a1aa", lineHeight: 1.55 }}>{statusText}</p>
        {gate === "login" && (
          <form onSubmit={(event) => void signIn(event)}>
            <label htmlFor="opencrew-auth-token" style={{ display: "block", marginBottom: 8, color: "#d4d4d8", fontSize: 13, fontWeight: 600 }}>Access token</label>
            <input
              id="opencrew-auth-token"
              type="password"
              autoComplete="current-password"
              autoFocus
              required
              value={token}
              onChange={(event) => setToken(event.currentTarget.value)}
              placeholder="Paste the server access token"
              style={{ boxSizing: "border-box", width: "100%", border: "1px solid rgba(255,255,255,.16)", borderRadius: 12, padding: "12px 14px", color: "#f4f4f5", background: "rgba(0,0,0,.28)", outlineColor: "#fb7185", font: "inherit" }}
            />
            {error && <p role="alert" style={{ margin: "10px 0 0", color: "#fda4af", fontSize: 13 }}>{error}</p>}
            <button
              type="submit"
              disabled={busy || !token}
              style={{ width: "100%", marginTop: 16, border: 0, borderRadius: 12, padding: "12px 16px", color: "#18181b", background: busy ? "#a1a1aa" : "#fda4af", font: "inherit", fontWeight: 700, cursor: busy ? "wait" : "pointer" }}
            >
              {busy ? "Verifying…" : "Continue"}
            </button>
          </form>
        )}
        {(gate === "unavailable" || gate === "checking") && (
          <button type="button" onClick={() => void refresh()} style={{ border: "1px solid rgba(255,255,255,.16)", borderRadius: 12, padding: "10px 14px", color: "#f4f4f5", background: "rgba(255,255,255,.06)", font: "inherit", cursor: "pointer" }}>
            Retry connection
          </button>
        )}
        <p style={{ margin: "18px 0 0", color: "#71717a", fontSize: 12, lineHeight: 1.5 }}>The token is exchanged for a short-lived, HTTP-only session cookie and is not stored in browser storage.</p>
      </section>
    </main>
  );
}
