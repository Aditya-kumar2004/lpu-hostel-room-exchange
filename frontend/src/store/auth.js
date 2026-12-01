import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { configureApi } from "@/services/api";

export const useAuth = create(
  persist(
    (set) => ({
      user: null,
      access: null,
      refresh: null,
      login: ({ user, access, refresh }) => set({ user, access, refresh }),
      logout: () => set({ user: null, access: null, refresh: null }),
    }),
    {
      name: "lpu-auth",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ user: s.user, access: s.access, refresh: s.refresh }),
    },
  ),
);

configureApi({
  getToken: () => useAuth.getState().access,
  onUnauthorized: () => useAuth.getState().logout(),
});
