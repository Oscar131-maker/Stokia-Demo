import type { ReactNode } from "react";
import { Navigate, Route, BrowserRouter, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Pos } from "./pages/Pos";
import { SalesHistory } from "./pages/SalesHistory";
import { Cash } from "./pages/Cash";
import { InventoryPage } from "./pages/Inventory";
import { CategoriesPage } from "./pages/Categories";
import { WarehousesPage } from "./pages/Warehouses";
import { Customers } from "./pages/Customers";
import { Suppliers } from "./pages/Suppliers";
import { ProductsPage } from "./pages/Products";
import { PurchasesPage } from "./pages/Purchases";
import { ReportsPage } from "./pages/Reports";
import { AuditPage } from "./pages/Audit";
import { useAuthStore } from "./store/auth";

const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            fontFamily: "Poppins, sans-serif",
            fontSize: "0.875rem",
            maxWidth: "min(92vw, 420px)",
            wordBreak: "break-word",
          },
        }}
      />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/pos" element={<Pos />} />
            <Route path="/pos/historial" element={<SalesHistory />} />
            <Route path="/caja" element={<Cash />} />
            <Route path="/inventario" element={<InventoryPage />} />
            <Route path="/categorias" element={<CategoriesPage />} />
            <Route path="/bodegas" element={<WarehousesPage />} />
            <Route path="/clientes" element={<Customers />} />
            <Route path="/proveedores" element={<Suppliers />} />
            <Route path="/productos" element={<ProductsPage />} />
            <Route path="/compras" element={<PurchasesPage />} />
            <Route path="/reportes" element={<ReportsPage />} />
            <Route path="/auditoria" element={<AuditPage />} />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
