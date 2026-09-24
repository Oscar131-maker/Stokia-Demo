import axios from "axios";
import { useAuthStore } from "../store/auth";

// En desarrollo, "/api/v1" pasa por el proxy de Vite hacia el backend local (ver
// vite.config.ts). En produccion (Railway), el frontend y el backend son servicios
// distintos con dominios distintos, asi que VITE_API_URL debe apuntar a la URL
// publica del backend (definida como variable de entorno al momento del build).
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api/v1",
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
    }
    return Promise.reject(error);
  },
);

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
    return error.message;
  }
  return "Ocurrio un error inesperado";
}
