import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { login, fetchCurrentUser } from "../api/auth";
import { useAuthStore } from "../store/auth";
import { getErrorMessage } from "../api/client";
import { IconWrenchBolt } from "../components/icons";

export function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const token = await login(username, password);
      const user = await fetchCurrentUser(token);
      setSession(token, user);
      navigate("/dashboard");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border-2 border-hairline bg-surface p-8 shadow-[4px_4px_0_0_rgba(28,27,25,0.08)]">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-steel">
            <IconWrenchBolt className="h-6 w-6 text-accent" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">STOKIA</h1>
            <p className="text-sm text-muted">Sistema de gestion para ferreteria</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
              Usuario
            </label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              className="w-full rounded-md border-2 border-hairline bg-canvas px-3 py-2.5 text-sm text-ink outline-none focus:border-accent"
              placeholder="admin"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
              Contrasena
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full rounded-md border-2 border-hairline bg-canvas px-3 py-2.5 text-sm text-ink outline-none focus:border-accent"
              placeholder="********"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="mt-2 rounded-md bg-accent py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-active disabled:opacity-60"
          >
            {loading ? "Ingresando..." : "Ingresar"}
          </button>
        </form>
      </div>
    </div>
  );
}
