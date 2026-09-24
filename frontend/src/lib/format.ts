export function formatMoney(value: string | number): string {
  const num = typeof value === "string" ? Number(value) : value;
  return num.toLocaleString("es-EC", { style: "currency", currency: "USD" });
}

export function formatQuantity(value: string | number): string {
  const num = typeof value === "string" ? Number(value) : value;
  return num.toLocaleString("es-EC", { maximumFractionDigits: 2 });
}

export function roleLabel(role: string): string {
  const labels: Record<string, string> = {
    administrador: "Administrador",
    gerencia: "Gerencia",
    cajero: "Cajero",
    bodega: "Bodega",
    compras: "Compras",
  };
  return labels[role] ?? role;
}
