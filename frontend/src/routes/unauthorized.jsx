import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { ROLE_META } from "@/config/roles";
import { useAuth } from "@/store/auth";

export const Route = createFileRoute("/unauthorized")({
  head: () => ({
    meta: [
      { title: "Access denied – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Unauthorized,
});

function Unauthorized() {
  const user = useAuth((s) => s.user);
  return (
    <div className="grid min-h-screen place-items-center bg-blue-wash px-4 text-center">
      <div className="max-w-md">
        <ShieldAlert className="mx-auto size-16 text-lpu-orange" />
        <p className="mt-4 text-6xl font-extrabold text-navy-900">403</p>
        <h1 className="mt-2 text-xl font-bold text-navy-900">You don't have access to this page</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This area is restricted to a different role.
        </p>
        <Link
          to={user ? ROLE_META[user.role].home : "/login"}
          className="mt-6 inline-flex rounded-xl bg-lpu-orange px-5 py-3 font-semibold text-primary-foreground"
        >
          {user ? "Go to my dashboard" : "Sign in"}
        </Link>
      </div>
    </div>
  );
}
