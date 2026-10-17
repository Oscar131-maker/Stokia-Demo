import { useState, type ComponentType } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useAuthStore } from "../store/auth";
import { roleLabel } from "../lib/format";
import { IconAlert, IconBox, IconCart, IconCash, IconChart, IconChevron, IconClipboard, IconGrid, IconLogout, IconShield, IconTag, IconTruck, IconUsers, IconWrenchBolt } from "./icons";
import { useQuery } from "@tanstack/react-query";
import { getCurrentRegister } from "../api/cash";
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
  { to: "/dashboard", label: "Tablero", icon: IconGrid, roles: ["administrador", "gerencia"] },
  {
    to: "/pos",
    label: "Punto de venta",
    icon: IconCart,
    roles: ["administrador", "gerencia", "cajero"],
    children: [
      { to: "/pos", label: "Nueva venta" },
      { to: "/pos/historial", label: "Historial" },
    ],
  },
  { to: "/caja", label: "Caja", icon: IconCash, roles: ["administrador", "gerencia", "cajero"] },
  { to: "/productos", label: "Productos", icon: IconTag, roles: ["administrador", "gerencia", "bodega", "compras"] },
  { to: "/inventario", label: "Inventario", icon: IconBox, roles: ["administrador", "gerencia", "bodega", "compras", "cajero"] },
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
  { to: "/reportes", label: "Reportes", icon: IconChart, roles: ["administrador", "gerencia"] },
  { to: "/auditoria", label: "Auditoria", icon: IconShield, roles: ["administrador", "gerencia"] },
  { to: "/categorias", label: "Categorias", icon: IconClipboard, roles: ["administrador", "gerencia", "bodega", "compras"] },
  { to: "/bodegas", label: "Bodegas", icon: IconBox, roles: ["administrador", "gerencia", "bodega"] },
  { to: "/clientes", label: "Clientes", icon: IconUsers, roles: ["administrador", "gerencia", "cajero"] },
];

export function Layout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const { data: register } = useQuery({
    queryKey: ["current-register"],
    queryFn: getCurrentRegister,
    enabled: !!user && ["administrador", "gerencia", "cajero"].includes(user.role.name),
    refetchInterval: 30000,
  });

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role.name)));

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col justify-between bg-steel text-white/90">
        <div>
          <div className="flex items-center gap-2 px-5 py-6">
            <IconWrenchBolt className="h-6 w-6 text-accent" />
            <span className="font-display text-lg font-bold tracking-tight text-white">STOKIA</span>
          </div>
          <nav className="flex flex-col gap-0.5 px-3">
            {visibleItems.map((item) => {
              if (!item.children) {
                return (
                  <NavLink
                    key={item.to}
                    to={item.to!}
                    className={({ isActive }) =>
                      clsx(
                        "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                        isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
                      )
                    }
                  >
                    <item.icon className="h-4.5 w-4.5" />
                    {item.label}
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
                      className={({ isActive }) =>
                        clsx(
                          "flex flex-1 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                          isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
                        )
                      }
                    >
                      <item.icon className="h-4.5 w-4.5" />
                      {item.label}
                    </NavLink>
                    <button
                      onClick={() => setCollapsed((c) => ({ ...c, [item.label]: expanded }))}
                      className="rounded-md p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                      title={expanded ? "Contraer" : "Expandir"}
                    >
                      <IconChevron
                        className={clsx("h-3.5 w-3.5 transition-transform", expanded ? "rotate-90" : "rotate-0")}
                      />
                    </button>
                  </div>
                  {expanded && (
                    <div className="ml-[26px] flex flex-col gap-0.5 border-l border-white/10 pl-2.5">
                      {item.children.map((child) => (
                        <NavLink
                          key={child.to}
                          to={child.to}
                          end
                          className={({ isActive }) =>
                            clsx(
                              "rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                              isActive ? "bg-white/10 text-white" : "text-white/55 hover:bg-white/5 hover:text-white",
                            )
                          }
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

        <div className="border-t border-white/10 px-5 py-4">
          <div className="mb-3 flex items-center justify-between text-xs text-white/60">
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
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-white">{user?.full_name}</p>
              <p className="text-xs text-white/50">{user && roleLabel(user.role.name)}</p>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-md p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
              title="Cerrar sesion"
            >
              <IconLogout className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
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
