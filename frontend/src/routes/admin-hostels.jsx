import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Building2, Layers, Loader2, Plus, Power } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { extractApiError } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/admin-hostels")({
  head: () => ({
    meta: [
      { title: "Hostels & Blocks Manager – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHostelsPage,
});

function AdminHostelsPage() {
  const user = useLiveProfile();
  const queryClient = useQueryClient();

  const [newHostel, setNewHostel] = useState({
    code: "",
    name: "",
    gender_policy: "BOYS",
    address: "",
  });
  const [newBlock, setNewBlock] = useState({
    hostel: "",
    code: "",
    name: "",
  });

  const { data: activeHostels, isLoading: activeLoading } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: inactiveHostels } = useQuery({
    queryKey: ["hostels", "inactive"],
    queryFn: () => hostelService.listHostels({ isActive: false }),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: blocks, isLoading: blocksLoading } = useQuery({
    queryKey: ["blocks", "all"],
    queryFn: () => hostelService.listBlocks(),
    enabled: Boolean(user),
    retry: false,
  });

  const allHostels = useMemo(() => {
    const active = Array.isArray(activeHostels) ? activeHostels : [];
    const inactive = Array.isArray(inactiveHostels) ? inactiveHostels : [];
    const seen = new Set(active.map((h) => h.id));
    return [...active, ...inactive.filter((h) => !seen.has(h.id))];
  }, [activeHostels, inactiveHostels]);

  const activeHostelsList = useMemo(
    () => (Array.isArray(activeHostels) ? activeHostels : []),
    [activeHostels],
  );
  const blocksList = useMemo(() => (Array.isArray(blocks) ? blocks : []), [blocks]);

  const effectiveBlockHostelId = newBlock.hostel || String(activeHostelsList[0]?.id ?? "");

  const createHostelMutation = useMutation({
    mutationFn: (payload) => hostelService.createHostel(payload),
    onSuccess: () => {
      toast.success("Hostel added to PostgreSQL.");
      setNewHostel({ code: "", name: "", gender_policy: "BOYS", address: "" });
      queryClient.invalidateQueries({ queryKey: ["hostels"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to create hostel.")),
  });

  const toggleHostelMutation = useMutation({
    mutationFn: ({ id, is_active }) => hostelService.updateHostel(id, { is_active }),
    onSuccess: (updated) => {
      toast.success(`${updated.code} marked ${updated.is_active ? "Active" : "Inactive"}.`);
      queryClient.invalidateQueries({ queryKey: ["hostels"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to update hostel status.")),
  });

  const createBlockMutation = useMutation({
    mutationFn: (payload) => hostelService.createBlock(payload),
    onSuccess: () => {
      toast.success("Block added to hostel.");
      setNewBlock((prev) => ({ ...prev, code: "", name: "" }));
      queryClient.invalidateQueries({ queryKey: ["blocks"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to create block.")),
  });

  const handleCreateHostel = (e) => {
    e.preventDefault();
    if (!newHostel.code.trim() || !newHostel.name.trim()) {
      toast.error("Hostel code and name are required.");
      return;
    }
    createHostelMutation.mutate({
      ...newHostel,
      code: newHostel.code.trim().toUpperCase(),
      name: newHostel.name.trim(),
      address: newHostel.address.trim(),
    });
  };

  const handleCreateBlock = (e) => {
    e.preventDefault();
    if (!effectiveBlockHostelId || !newBlock.code.trim() || !newBlock.name.trim()) {
      toast.error("Select a hostel and enter block code and name.");
      return;
    }
    createBlockMutation.mutate({
      hostel: Number(effectiveBlockHostelId),
      code: newBlock.code.trim().toUpperCase(),
      name: newBlock.name.trim(),
    });
  };

  const stats = [
    {
      label: "Total Hostels",
      value: allHostels.length,
      icon: Building2,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Active Hostels",
      value: activeHostelsList.length,
      icon: Power,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Total Blocks",
      value: blocksList.length,
      icon: Layers,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Co-ed / Specialized",
      value: allHostels.filter((h) => h.gender_policy === "COED").length,
      icon: Building2,
      tone: "bg-violet-50 text-violet-600",
    },
  ];

  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="Hostels & Blocks Management">
      <div className="space-y-4">
        <div className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <h1 className="text-lg font-extrabold text-navy-900">Campus Hostels &amp; Blocks</h1>
          <p className="text-xs text-muted-foreground">
            Create hostels, toggle operational status, and organize residential blocks across LPU.
          </p>
        </div>

        <OverviewStatGrid stats={stats} />

        {/* Creation Forms */}
        <div className="grid gap-4 lg:grid-cols-2">
          <form
            onSubmit={handleCreateHostel}
            className="space-y-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm"
          >
            <h2 className="text-sm font-bold text-navy-900">Add New Hostel</h2>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                value={newHostel.code}
                onChange={(e) => setNewHostel((s) => ({ ...s, code: e.target.value }))}
                placeholder="Code (e.g. BH-7)"
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <input
                value={newHostel.name}
                onChange={(e) => setNewHostel((s) => ({ ...s, name: e.target.value }))}
                placeholder="Hostel Name (e.g. Boys Hostel 7)"
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring sm:col-span-2"
              />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-[130px_1fr_auto]">
              <select
                value={newHostel.gender_policy}
                onChange={(e) => setNewHostel((s) => ({ ...s, gender_policy: e.target.value }))}
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="BOYS">Boys</option>
                <option value="GIRLS">Girls</option>
                <option value="COED">Co-ed</option>
              </select>
              <input
                value={newHostel.address}
                onChange={(e) => setNewHostel((s) => ({ ...s, address: e.target.value }))}
                placeholder="Campus sector / address"
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={createHostelMutation.isPending}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-lpu-orange px-4 py-2 text-xs font-bold text-primary-foreground transition hover:brightness-110 disabled:opacity-60"
              >
                <Plus className="size-3.5" />
                <span>Add Hostel</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={handleCreateBlock}
            className="space-y-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm"
          >
            <h2 className="text-sm font-bold text-navy-900">Add Block to Hostel</h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <select
                value={effectiveBlockHostelId}
                onChange={(e) => setNewBlock((s) => ({ ...s, hostel: e.target.value }))}
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring sm:col-span-2"
              >
                {activeHostelsList.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    {h.code} · {h.name}
                  </option>
                ))}
              </select>
              <input
                value={newBlock.code}
                onChange={(e) => setNewBlock((s) => ({ ...s, code: e.target.value }))}
                placeholder="Block Code (e.g. C)"
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <input
                value={newBlock.name}
                onChange={(e) => setNewBlock((s) => ({ ...s, name: e.target.value }))}
                placeholder="Block Name (e.g. Block C)"
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createBlockMutation.isPending || activeHostelsList.length === 0}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-navy-800 disabled:opacity-60"
              >
                <Plus className="size-3.5" />
                <span>Add Block</span>
              </button>
            </div>
          </form>
        </div>

        {/* Hostels & Blocks Directory */}
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-navy-900">
                Hostels Directory ({allHostels.length})
              </h2>
              {activeLoading && <Loader2 className="size-4 animate-spin text-lpu-orange" />}
            </div>
            <div className="space-y-2">
              {allHostels.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/45 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-navy-900">
                      {h.code} · {h.name}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {h.gender_policy} · {h.address || "LPU Campus"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={toggleHostelMutation.isPending}
                    onClick={() =>
                      toggleHostelMutation.mutate({ id: h.id, is_active: !h.is_active })
                    }
                    className={cn(
                      "shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-bold transition",
                      h.is_active
                        ? "bg-emerald-50 text-emerald-700 hover:bg-rose-50 hover:text-rose-700"
                        : "bg-slate-200 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700",
                    )}
                  >
                    {h.is_active ? "Active" : "Inactive"}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-navy-900">
                Residential Blocks ({blocksList.length})
              </h2>
              {blocksLoading && <Loader2 className="size-4 animate-spin text-lpu-orange" />}
            </div>
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {blocksList.map((blk) => (
                <div
                  key={blk.id}
                  className="flex items-center justify-between rounded-xl border border-border/80 bg-blue-wash/45 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-navy-900">
                      {blk.hostel_code} · {blk.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{blk.hostel_name}</p>
                  </div>
                  <span className="rounded-full bg-blue-tint px-2.5 py-0.5 text-[10px] font-bold text-brand-blue">
                    Code {blk.code}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
