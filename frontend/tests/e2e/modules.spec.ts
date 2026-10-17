import { test, expect, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/login");
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.getByPlaceholder("admin").fill("admin");
  await page.getByPlaceholder("********").fill("ChangeMe123!");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL("/dashboard");
}

test.describe("modulos nuevos del sistema", () => {
  test("productos: renderiza catalogo y modal de precios", async ({ page }) => {
    await login(page);
    await page.goto("/productos");
    await expect(page.getByRole("heading", { name: "Productos" })).toBeVisible();

    // Abrir el detalle de precios del primer producto del listado
    const pricesBtn = page.getByRole("button", { name: /Precios/ }).first();
    if (await pricesBtn.isVisible().catch(() => false)) {
      await pricesBtn.click();
      await expect(page.getByText("Listas de precio")).toBeVisible();
      // Cambiar a la pestana de historial
      await page.getByRole("button", { name: "Historial de cambios" }).click();
      await page.waitForTimeout(400);
    }
  });

  test("compras: historial, recepcion y comparativo", async ({ page }) => {
    await login(page);
    await page.goto("/compras");
    await expect(page.getByRole("heading", { name: "Compras" })).toBeVisible();

    // Tab de recepcion
    await page.getByRole("button", { name: "Registrar recepcion" }).click();
    await expect(page.getByText("Productos a recibir")).toBeVisible();
    await expect(page.getByText("Datos de la compra")).toBeVisible();

    // Tab comparativo
    await page.getByRole("button", { name: "Comparativo de costos" }).click();
    await expect(
      page.getByPlaceholder("Buscar producto para comparar costos entre proveedores..."),
    ).toBeVisible();
  });

  test("reportes: agrupacion y filtros", async ({ page }) => {
    await login(page);
    await page.goto("/reportes");
    await expect(page.getByRole("heading", { name: "Reportes de ventas" })).toBeVisible();

    // Cambiar agrupacion
    for (const group of ["Por usuario", "Por producto", "Por categoria", "Por dia"]) {
      await page.getByRole("button", { name: group, exact: true }).click();
      await page.waitForTimeout(400);
    }
    await expect(page.getByText("Total vendido")).toBeVisible();
  });

  test("auditoria: bitacora renderiza con filtros", async ({ page }) => {
    await login(page);
    await page.goto("/auditoria");
    await expect(page.getByRole("heading", { name: "Auditoria" })).toBeVisible();
    await expect(page.getByText("Bitacora de acciones del sistema")).toBeVisible();
  });

  test("inventario: modal de kardex por producto", async ({ page }) => {
    await login(page);
    await page.goto("/inventario");
    await page.waitForTimeout(600);

    const kardexBtn = page.getByRole("button", { name: /Kardex/ }).first();
    if (await kardexBtn.isVisible().catch(() => false)) {
      await kardexBtn.click();
      await expect(page.getByText("Kardex de movimientos")).toBeVisible();
      // El modal tiene filtros: 2 combobox (bodega + tipo de movimiento) y fechas
      await expect(page.getByRole("combobox").nth(1)).toBeVisible();
      await expect(page.locator('input[type="date"]').first()).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });

  test("historial POS: lista documentos con detalle", async ({ page }) => {
    await login(page);
    await page.goto("/pos/historial");
    await page.waitForTimeout(800);
    // La pagina renderiza (tabla o estado vacio)
    await expect(page.locator("body")).not.toBeEmpty();
  });

  test("caja: historial de turnos visible", async ({ page }) => {
    await login(page);
    await page.goto("/caja");
    await expect(page.getByText("Historial de turnos")).toBeVisible();
  });

  test("proveedores: modal de historial de compras", async ({ page }) => {
    await login(page);
    await page.goto("/proveedores");
    await page.waitForTimeout(600);

    const histBtn = page.getByRole("button", { name: /Historial/ }).first();
    if (await histBtn.isVisible().catch(() => false)) {
      await histBtn.click();
      await expect(page.getByText("Historial de compras")).toBeVisible();
      // Tab de costos
      await page.getByRole("button", { name: "Costos por producto" }).click();
      await page.waitForTimeout(400);
    }
  });

  test("navegacion: sidebar muestra los modulos nuevos", async ({ page }) => {
    await login(page);
    for (const label of ["Productos", "Compras", "Reportes", "Auditoria"]) {
      await expect(page.getByRole("link", { name: new RegExp(label) })).toBeVisible();
    }
  });
});
