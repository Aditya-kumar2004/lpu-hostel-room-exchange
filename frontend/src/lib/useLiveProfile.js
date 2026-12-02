import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { authService } from "@/services/authService";
import { useAuth } from "@/store/auth";

/** Fetch and synchronize the signed-in user's live server profile without stale closures. */
export function useLiveProfile() {
  const user = useAuth((s) => s.user);

  const { data: liveProfile } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: () => authService.getProfile(),
    enabled: Boolean(user),
    refetchInterval: 30000,
    retry: false,
  });

  useEffect(() => {
    if (!liveProfile) return;
    const current = useAuth.getState().user;
    if (current) {
      useAuth.getState().setUser({ ...current, ...liveProfile });
    }
  }, [liveProfile]);

  return useMemo(() => (liveProfile ? { ...user, ...liveProfile } : user), [liveProfile, user]);
}
