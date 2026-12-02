import axios from "axios";

const rawApiBase = (import.meta.env["VITE_API_BASE_URL"] ?? "").trim();
export const API_BASE_URL = (rawApiBase || "http://localhost:8000").replace(/\/+$/, "");

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

const AUTH_NO_REFRESH_PATHS = [
  "/api/auth/login/",
  "/api/auth/register/",
  "/api/auth/token/refresh/",
  "/api/auth/logout/",
];

let getAccessToken = () => null;
let getRefreshToken = () => null;
let onTokenRefresh = () => {};
let onUnauthorized = () => {};
let refreshPromise = null;

export function configureApi(opts) {
  getAccessToken = opts.getToken;
  getRefreshToken = opts.getRefreshToken ?? (() => null);
  onTokenRefresh = opts.onTokenRefresh ?? (() => {});
  onUnauthorized = opts.onUnauthorized;
}

function normaliseError(error) {
  const data = error.response?.data;
  const normalised = {};
  if (data && typeof data === "object") {
    for (const [k, v] of Object.entries(data)) {
      normalised[k] = Array.isArray(v) ? v.map(String) : [String(v)];
    }
  } else {
    normalised["detail"] = [error.message];
  }
  return normalised;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const url = original?.url ?? "";
    const skipRefresh = AUTH_NO_REFRESH_PATHS.some((p) => url.includes(p));

    if (status === 401 && original && !original._retry && !skipRefresh) {
      const refresh = getRefreshToken();
      if (refresh) {
        original._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${api.defaults.baseURL}/api/auth/token/refresh/`, { refresh })
              .then((res) => {
                onTokenRefresh(res.data);
                return res.data.access;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const newAccess = await refreshPromise;
          original.headers.Authorization = `Bearer ${newAccess}`;
          return api(original);
        } catch {
          onUnauthorized();
          return Promise.reject(normaliseError(error));
        }
      }
      onUnauthorized();
    } else if (status === 401 && !skipRefresh) {
      onUnauthorized();
    }

    return Promise.reject(normaliseError(error));
  },
);
