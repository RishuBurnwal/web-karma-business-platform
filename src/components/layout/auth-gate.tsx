import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Auth } from "@/lib/auth-context";
type User = { username: string; role: "admin" };
export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => {
        if (!r.ok) throw new Error("Unable to check session.");
        return r.json();
      })
      .then((body) => setUser(body.user))
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);
  const logout = async () => {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) return;
    queryClient.clear();
    setUser(null);
  };
  if (loading)
    return <main className="grid min-h-screen place-items-center">Checking session…</main>;
  if (user) return <Auth.Provider value={{ user, logout }}>{children}</Auth.Provider>;
  return (
    <main className="grid min-h-screen place-items-center bg-background p-4">
      <form
        className="card-surface grid w-full max-w-sm gap-4 p-6"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const data = new FormData(event.currentTarget);
          try {
            const response = await fetch("/api/auth/login", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(Object.fromEntries(data)),
            });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error ?? "Sign in failed.");
            setUser(body.user);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Sign in failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="text-xl font-bold">Sign in to Web Karma</h1>
        <label className="grid gap-1 text-sm">
          Username
          <input
            name="username"
            autoComplete="username"
            required
            className="rounded border bg-background p-2"
          />
        </label>
        <label className="grid gap-1 text-sm">
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="rounded border bg-background p-2"
          />
        </label>
        <button disabled={busy} className="rounded bg-brand-blue p-2 text-white">
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
