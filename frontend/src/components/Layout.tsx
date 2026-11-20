import { useState, type ComponentType } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useAuthStore } from "../store/auth";
import { roleLabel } from "../lib/format";
import {
  IconAlert,
  IconBell,
  IconBox,
  IconCart,
  IconCash,
  IconChart,
  IconChevron,
  IconChevronDown,
  IconClipboard,
  IconGrid,
  IconLogout,
  IconMenu,
  IconSearch,
  IconShield,
  IconStore,
  IconTag,
  IconTruck,
  IconUsers,
  IconWrenchBolt,
} from "./icons";
import { useQuery } from "@tanstack/react-query";
import { getCurrentRegister } from "../api/cash";
import { listWarehouses } from "../api/catalog";
import type { RoleName } from "../types";

interface NavChild {
  to: string;
  label: string;
}

interface NavItem {
  to?: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  roles?: RoleName[];
  children?: NavChild[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "Inicio", icon: IconGrid, roles: ["administrador", "gerencia"] },
  {
    to: "/pos",
    label: "Punto de Venta",
    icon: IconCart,
    roles: ["administrador", "gerencia", "cajero"],
    children: [
      { to: "/pos", label: "Nueva venta" },
      { to: "/pos/historial", label: "Historial" },
      { to: "/pos/historial?ficha=venta", label: "Venta" },
      { to: "/pos/historial?ficha=proforma", label: "Proforma" },
      { to: "/pos/historial?ficha=remision", label: "Remisión" },
    ],
  },
  { to: "/caja", label: "Caja", icon: IconCash, roles: ["administrador", "gerencia", "cajero"] },
  { to: "/inventario", label: "Inventario", icon: IconBox, roles: ["administrador", "gerencia", "bodega", "compras", "cajero"] },
  { to: "/productos", label: "Productos", icon: IconTag, roles: ["administrador", "gerencia", "bodega", "compras"] },
  { to: "/categorias", label: "Categorías", icon: IconClipboard, roles: ["administrador", "gerencia", "bodega", "compras"] },
  {
    to: "/compras",
    label: "Compras",
    icon: IconTruck,
    roles: ["administrador", "gerencia", "compras"],
    children: [
      { to: "/compras", label: "Recepciones" },
      { to: "/proveedores", label: "Proveedores" },
    ],
  },
  { to: "/clientes", label: "Clientes", icon: IconUsers, roles: ["administrador", "gerencia", "cajero"] },
  { to: "/bodegas", label: "Bodegas", icon: IconStore, roles: ["administrador", "gerencia", "bodega"] },
  { to: "/reportes", label: "Reportes", icon: IconChart, roles: ["administrador", "gerencia"] },
  { to: "/auditoria", label: "Auditoría", icon: IconShield, roles: ["administrador", "gerencia"] },
];

export function Layout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [mini, setMini] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: register } = useQuery({
    queryKey: ["current-register"],
    queryFn: getCurrentRegister,
    enabled: !!user && ["administrador", "gerencia", "cajero"].includes(user.role.name),
    refetchInterval: 30000,
  });

  const { data: warehouses } = useQuery({
    queryKey: ["warehouses"],
    queryFn: listWarehouses,
    staleTime: 300_000,
  });

  const branchName = warehouses?.[0]?.name ?? "Sucursal Principal";

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role.name)));

  function handleLogout() {
    logout();
    navigate("/login");
  }

  const linkClass = (isActive: boolean) =>
    clsx(
      "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
      mini && "justify-center px-0",
      isActive
        ? "bg-accent font-semibold text-primary shadow-sm"
        : "text-white/65 hover:bg-white/5 hover:text-white",
    );

  const closeMobile = () => setMobileOpen(false);

  // Los children pueden llevar query string (?ficha=venta). NavLink solo compara
  // pathname, asi que el estado activo se resuelve comparando path + query.
  const isChildActive = (childTo: string) => {
    const [path, query] = childTo.split("?");
    if (location.pathname !== path) return false;
    if (!query) return !new URLSearchParams(location.search).has("ficha");
    return location.search.includes(query);
  };

  return (
    <div className="flex min-h-screen">
      {/* Backdrop del drawer movil */}
      {mobileOpen && (
        <button
          aria-label="Cerrar menú"
          onClick={closeMobile}
          className="fixed inset-0 z-40 bg-ink/50 lg:hidden"
        />
      )}

      {/* Sidebar navy con acento amarillo (identidad Stokia). En movil es un
          drawer off-canvas; en escritorio es fija y puede colapsar a iconos. */}
      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col justify-between overflow-hidden bg-primary text-white/90 transition-all duration-200 lg:static lg:translate-x-0",
          mini && "lg:w-[76px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="relative z-10 min-h-0 flex-1 overflow-y-auto">
          {/* Logo de marca */}
          <div className={clsx("flex items-center gap-3 px-5 pb-6 pt-6", mini && "lg:justify-center lg:px-0")}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent">
              <IconWrenchBolt className="h-5.5 w-5.5 text-primary" />
            </div>
            <div className={clsx("leading-tight", mini && "lg:hidden")}>
              <p className="font-display text-lg font-bold tracking-tight text-white">Stokia</p>
              <p className="text-[10px] font-medium text-white/50">Gestión para Ferreterías</p>
            </div>
          </div>

          <nav className={clsx("flex flex-col gap-1 px-4 pb-4", mini && "lg:px-3")}>
            {visibleItems.map((item) => {
              if (!item.children) {
                return (
                  <NavLink
                    key={item.to}
                    to={item.to!}
                    title={item.label}
                    onClick={closeMobile}
                    className={({ isActive }) =>
                      linkClass(
                        isActive ||
                          (!!item.children && !!item.to && location.pathname.startsWith(item.to)),
                      )
                    }
                  >
                    <item.icon className="h-5 w-5 shrink-0" />
                    <span className={clsx(mini && "lg:hidden")}>{item.label}</span>
                  </NavLink>
                );
              }

              const inSection = item.to ? location.pathname.startsWith(item.to) : false;
              const expanded = collapsed[item.label] !== true || inSection;
              return (
                <div key={item.label}>
                  <div className="flex items-center">
                    <NavLink
                      to={item.to!}
                      onClick={closeMobile}
                      className={({ isActive }) => clsx(linkClass(isActive || inSection), "flex-1")}
                    >
                      <item.icon className="h-5 w-5 shrink-0" />
                      <span className={clsx(mini && "lg:hidden")}>{item.label}</span>
                    </NavLink>
                    <button
                      onClick={() => setCollapsed((c) => ({ ...c, [item.label]: expanded }))}
                      className={clsx(
                        "rounded-md p-1.5 text-white/40 transition-colors hover:bg-white/10 hover:text-white",
                        mini && "lg:hidden",
                      )}
                      title={expanded ? "Contraer" : "Expandir"}
                    >
                      <IconChevron
                        className={clsx("h-3.5 w-3.5 transition-transform", expanded ? "rotate-90" : "rotate-0")}
                      />
                    </button>
                  </div>
                  {expanded && !mini && (
                    <div className="ml-[27px] flex flex-col gap-0.5 border-l border-white/10 pl-3">
                      {item.children.map((child) => (
                        <NavLink
                          key={child.to}
                          to={child.to}
                          end
                          onClick={closeMobile}
                          className={clsx(
                            "rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                            isChildActive(child.to)
                              ? "bg-accent/15 font-semibold text-accent"
                              : "text-white/55 hover:bg-white/5 hover:text-white",
                          )}
                        >
                          {child.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Pie: estado de caja + usuario */}
        <div className={clsx("relative z-10 border-t border-white/10 px-5 py-4", mini && "lg:px-3")}>
          <div
            className={clsx(
              "mb-3 flex items-center justify-between text-xs text-white/60",
              mini && "lg:hidden",
            )}
          >
            <span>Caja</span>
            {register ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/20 px-2 py-0.5 font-semibold text-success">
                <span className="h-1.5 w-1.5 rounded-full bg-success" /> Abierta
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-semibold text-white/60">
                Cerrada
              </span>
            )}
          </div>
          <div className={clsx("flex items-center gap-2", mini ? "lg:flex-col lg:gap-3" : "justify-between")}>
            <span
              className={clsx(
                "hidden h-2.5 w-2.5 rounded-full",
                register ? "bg-success" : "bg-white/30",
                mini && "lg:inline",
              )}
              title={register ? "Caja abierta" : "Caja cerrada"}
            />
            <div className={clsx("min-w-0", mini && "lg:hidden")}>
              <p className="truncate text-sm font-semibold text-white">{user?.full_name}</p>
              <p className="text-xs text-white/50">{user && roleLabel(user.role.name)}</p>
            </div>
            <button
              onClick={handleLogout}
              className="shrink-0 rounded-lg p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-accent"
              title="Cerrar sesión"
            >
              <IconLogout className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Adorno: silueta de herramienta como en los mockups */}
        <IconWrenchBolt
          aria-hidden
          className="pointer-events-none absolute -bottom-6 -left-6 h-32 w-32 text-white/5"
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar navy con buscador, sucursal y usuario */}
        <header className="relative z-20 flex h-16 shrink-0 items-center gap-3 bg-primary px-3 sm:gap-4 sm:px-5">
          {/* Acentos amarillos diagonales (motivo de marca) */}
          <div className="pointer-events-none absolute right-0 top-0 h-full w-40 overflow-hidden" aria-hidden>
            <div className="absolute -right-10 top-0 h-24 w-16 -skew-x-12 bg-accent/90" />
            <div className="absolute -right-24 top-0 h-24 w-10 -skew-x-12 bg-accent/40" />
          </div>

          <button
            onClick={() => {
              setMobileOpen((v) => !v);
              setMini((m) => !m);
            }}
            className="shrink-0 rounded-lg p-2 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            title="Mostrar/ocultar menú"
          >
            <IconMenu className="h-5 w-5" />
          </button>

          <div className="hidden items-center gap-2 text-white md:flex">
            <IconStore className="h-4.5 w-4.5 text-accent" />
            <div className="leading-tight">
              <p className="text-sm font-semibold">Ferretería Stokia</p>
              <p className="text-[11px] text-white/55">{branchName}</p>
            </div>
          </div>

          <div className="relative mx-auto hidden w-full max-w-md lg:block">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              placeholder="Buscar en el sistema..."
              className="w-full rounded-lg border border-white/10 bg-white/10 py-2 pl-10 pr-3 text-sm text-white outline-none transition-colors placeholder:text-white/40 focus:border-accent/60 focus:bg-white/15"
            />
          </div>

          <div className="ml-auto flex items-center gap-1.5 lg:ml-0">
            <button
              className="relative rounded-lg p-2 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              title="Notificaciones"
            >
              <IconBell className="h-5 w-5" />
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-primary" />
            </button>

            <div className="ml-1 flex items-center gap-2.5 rounded-xl bg-white/10 py-1.5 pl-1.5 pr-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-display text-sm font-bold text-primary">
                {(user?.full_name ?? "S").charAt(0).toUpperCase()}
              </div>
              <div className="hidden leading-tight sm:block">
                <p className="max-w-[140px] truncate text-[13px] font-semibold text-white">{user?.full_name}</p>
                <p className="text-[11px] text-white/55">{user && roleLabel(user.role.name)}</p>
              </div>
              <IconChevronDown className="h-3.5 w-3.5 text-white/50" />
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function LowStockBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
      <IconAlert className="h-3.5 w-3.5" /> {count} con stock bajo
    </span>
  );
}
