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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-primary px-4">
      {/* Acentos diagonales amarillos (motivo de marca) */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 -skew-x-12 rounded-[3rem] bg-accent/10" />
      <div className="pointer-events-none absolute -bottom-32 -right-16 h-96 w-56 -skew-x-12 bg-accent" />
      <div className="pointer-events-none absolute -bottom-32 right-32 h-96 w-16 -skew-x-12 bg-accent/30" />
      <IconWrenchBolt
        aria-hidden
        className="pointer-events-none absolute bottom-10 left-10 h-48 w-48 text-white/5"
      />

      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent shadow-lg">
            <IconWrenchBolt className="h-7 w-7 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white">Stokia</h1>
            <p className="mt-1 text-sm text-white/60">Sistema de Gestión para Ferreterías</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-2xl bg-surface p-8 shadow-2xl">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-body">Usuario</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              className="input"
              placeholder="admin"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-body">Contraseña</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="input"
              placeholder="********"
            />
          </div>
          <button type="submit" disabled={loading} className="btn-brand mt-2 py-3 font-bold uppercase tracking-wide">
            {loading ? "Ingresando..." : "Ingresar"}
          </button>
        </form>
      </div>
    </div>
  );
}
