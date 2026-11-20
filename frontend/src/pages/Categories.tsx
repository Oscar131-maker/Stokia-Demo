import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { listCategories, createCategory, updateCategory, deleteCategory } from "../api/catalog";
import { IconBox } from "../components/icons";
import type { Category } from "../types";

export function CategoriesPage() {
  const queryClient = useQueryClient();
  const { data: categories, isLoading } = useQuery({ queryKey: ["categories"], queryFn: listCategories });

  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState({ name: "", description: "" });

  const createMutation = useMutation({
    mutationFn: async () => {
      await createCategory({ name: form.name, description: form.description || undefined });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      closeModal();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      await updateCategory(editing.id, { name: form.name, description: form.description || undefined });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      closeModal();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["categories"] }),
  });

  function closeModal() {
    setIsOpen(false);
    setEditing(null);
    setForm({ name: "", description: "" });
  }

  function openCreate() {
    setEditing(null);
    setForm({ name: "", description: "" });
    setIsOpen(true);
  }

  function openEdit(category: Category) {
    setEditing(category);
    setForm({ name: category.name, description: category.description ?? "" });
    setIsOpen(true);
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconBox className="h-6 w-6 text-primary" />
          <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Categorias</h1>
        </div>
        <button
          onClick={openCreate}
          className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90"
        >
          Nueva categoria
        </button>
      </header>

      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando categorias...</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Nombre</th>
                <th className="pb-2">Descripcion</th>
                <th className="pb-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {categories?.map((category) => (
                <tr key={category.id} className="border-b border-hairline/60 last:border-0">
                  <td className="py-2.5 font-medium text-ink">{category.name}</td>
                  <td className="py-2.5 text-muted">{category.description}</td>
                  <td className="py-2.5 text-right">
                    <button
                      onClick={() => openEdit(category)}
                      className="mr-3 text-xs font-semibold text-primary hover:underline"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => deleteMutation.mutate(category.id)}
                      className="text-xs font-semibold text-danger hover:underline"
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="flex w-full max-w-md max-h-[85vh] flex-col rounded-xl border border-hairline bg-surface shadow-xl">
            <div className="border-b border-hairline p-4">
              <h2 className="font-display text-xl font-bold text-ink">
                {editing ? "Editar categoria" : "Nueva categoria"}
              </h2>
            </div>
            <div className="overflow-y-auto p-4 sm:p-6">
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Nombre</label>
                  <input
                    placeholder="Ej. Herramientas"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Descripcion</label>
                  <input
                    placeholder="Ej. Productos manuales para trabajo de taller"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-hairline p-4">
              <button
                onClick={closeModal}
                className="rounded-md border border-hairline px-4 py-2 text-sm font-semibold text-ink hover:bg-hairline"
              >
                Cancelar
              </button>
              <button
                onClick={() => (editing ? updateMutation.mutate() : createMutation.mutate())}
                disabled={!form.name}
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90 disabled:opacity-50"
              >
                {editing ? "Guardar cambios" : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
