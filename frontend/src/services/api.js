import axios from "axios";

export const USE_MOCK = (import.meta.env["VITE_USE_MOCK"] ?? "true") !== "false";

export const api = axios.create({
  baseURL: import.meta.env["VITE_API_BASE_URL"] ?? "http://localhost:8000",
  headers: { "Content-Type": "application/json" },
});

let getAccessToken = () => null;
let onUnauthorized = () => {};
export function configureApi(opts) {
  getAccessToken = opts.getToken;
  onUnauthorized = opts.onUnauthorized;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    if (error.response?.status === 401) {
      // TODO: attempt POST /api/auth/token/refresh/ before logging out.
      onUnauthorized();
    }
    const data = error.response?.data;
    const normalised = {};
    if (data && typeof data === "object") {
      for (const [k, v] of Object.entries(data))
        normalised[k] = Array.isArray(v) ? v.map(String) : [String(v)];
    } else normalised["detail"] = [error.message];
    return Promise.reject(normalised);
  },
);
