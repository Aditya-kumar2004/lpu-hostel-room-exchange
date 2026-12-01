import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { BedDouble, Building2, Download, Loader2, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OccupancyDonut, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { downloadOccupancyReportCsv } from "@/lib/csv";
import { formatDateTime, formatRoomType, summarizeOccupancy } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/occupancy")({
  head: () => ({
    meta: [
      { title: "Occupancy & Residents – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OccupancyPage,
});

function OccupancyPage() {
  const user = useLiveProfile();
  const isWardenOnly = user?.role === "WARDEN";
  const assignedHostelCode = isWardenOnly ? (user?.hostel ?? "") : "";

  const [selectedHostel, setSelectedHostel] = useState("");
  const [availabilityFilter, setAvailabilityFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const effectiveHostelCode = isWardenOnly ? assignedHostelCode : selectedHostel;

  const { data: hostels } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: rooms, isLoading: roomsLoading } = useQuery({
    queryKey: ["occupancy-rooms", effectiveHostelCode || "ALL"],
    queryFn: () =>
      hostelService.listRooms(
        effectiveHostelCode
          ? { hostel_code: effectiveHostelCode, is_active: true }
          : { is_active: true },
      ),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: allocations, isLoading: allocLoading } = useQuery({
    queryKey: ["occupancy-allocations", effectiveHostelCode || "ALL"],
    queryFn: () => hostelService.listAllocations(),
    enabled: Boolean(user),
    retry: false,
  });

  const hostelsList = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);

  const scopedAllocations = useMemo(() => {
    const list = Array.isArray(allocations) ? allocations : [];
    if (!effectiveHostelCode) return list;
    return list.filter((a) => a.hostel_code === effectiveHostelCode);
  }, [allocations, effectiveHostelCode]);

  const occupancy = useMemo(() => summarizeOccupancy(rooms), [rooms]);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return occupancy.rooms.filter((r) => {
      const occ = r.occupied_beds || 0;
      const cap = r.capacity || 0;
      if (availabilityFilter === "VACANT" && occ >= cap) return false;
      if (availabilityFilter === "FULL" && occ < cap) return false;
      if (!q) return true;
      return (
        r.room_number.toLowerCase().includes(q) ||
        (r.block_name ?? "").toLowerCase().includes(q) ||
        (r.hostel_code ?? "").toLowerCase().includes(q)
      );
    });
  }, [occupancy.rooms, availabilityFilter, search]);

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopedAllocations;
    return scopedAllocations.filter(
      (a) =>
        a.student_name.toLowerCase().includes(q) ||
        (a.student_reg_no ?? "").toLowerCase().includes(q) ||
        a.student_email.toLowerCase().includes(q) ||
        a.room_number.toLowerCase().includes(q) ||
        a.hostel_code.toLowerCase().includes(q),
    );
  }, [scopedAllocations, search]);

  const stats = [
    {
      label: effectiveHostelCode ? `${effectiveHostelCode} Rooms` : "Active Rooms",
      value: occupancy.totalRooms,
      icon: Building2,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Total Beds",
      value: occupancy.totalBeds,
      icon: BedDouble,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Occupied Beds",
      value: occupancy.occupiedBeds,
      icon: Users,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Vacant Beds",
      value: occupancy.vacantBeds,
      icon: BedDouble,
      tone: "bg-amber-50 text-amber-600",
    },
  ];

  const handleExport = () => {
    downloadOccupancyReportCsv({
      prefix: "hostel-occupancy",
      scope: effectiveHostelCode || "all",
      rooms: filteredRooms,
      allocations: scopedAllocations,
    });
    toast.success(`Exported CSV for ${effectiveHostelCode || "all hostels"}.`);
  };

  return (
    <DashboardLayout
      roles={["WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"]}
      title="Hostel Occupancy & Bed Ledger"
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wide text-lpu-orange uppercase">
              {isWardenOnly
                ? `Assigned Hostel · ${assignedHostelCode || "Unassigned"}`
                : "Campus Inventory"}
            </p>
            <h1 className="text-lg font-extrabold text-navy-900">Live Room &amp; Bed Occupancy</h1>
            <p className="text-xs text-muted-foreground">
              Real-time bed capacities and active student allocations synchronized with PostgreSQL.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isWardenOnly && (
              <select
                value={selectedHostel}
                onChange={(e) => setSelectedHostel(e.target.value)}
                aria-label="Filter by hostel"
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="">All Hostels</option>
                {hostelsList.map((h) => (
                  <option key={h.id} value={h.code}>
                    {h.code} · {h.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lpu-orange px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:brightness-110"
            >
              <Download className="size-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <OverviewStatGrid stats={stats} />

        {/* Filter Bar + Summary Donut */}
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <section className="flex flex-col items-center justify-center rounded-2xl border border-border/90 bg-card p-5 shadow-sm">
            <OccupancyDonut percentage={occupancy.percentage} sizeCls="size-28" />
            <p className="mt-3 text-sm font-bold text-navy-900">
              {occupancy.occupiedBeds} / {occupancy.totalBeds} Beds Filled
            </p>
            <p className="mt-0.5 text-center text-xs text-muted-foreground">
              {occupancy.vacantBeds} open bed(s) available across {occupancy.totalRooms} room(s).
            </p>
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search room number, block, student name, or reg no…"
                  className="w-full rounded-xl border border-input bg-background py-2 pr-3 pl-9 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {[
                  { id: "ALL", label: "All Rooms" },
                  { id: "VACANT", label: "Has Vacancy" },
                  { id: "FULL", label: "Full" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvailabilityFilter(opt.id)}
                    className={cn(
                      "cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold transition",
                      availabilityFilter === opt.id
                        ? "bg-navy-900 text-white"
                        : "border border-border bg-blue-wash/60 text-navy-900 hover:border-lpu-orange",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {roomsLoading ? (
              <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading room inventory…</span>
              </div>
            ) : filteredRooms.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
                No rooms match the current filter.
              </div>
            ) : (
              <div className="mt-3 max-h-80 overflow-y-auto pr-1">
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredRooms.map((rm) => {
                    const occ = rm.occupied_beds || 0;
                    const cap = rm.capacity || 0;
                    const vacant = Math.max(0, cap - occ);
                    return (
                      <div
                        key={rm.id}
                        className="rounded-xl border border-border/80 bg-blue-wash/45 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-navy-900">
                            {rm.hostel_code} · {rm.room_number}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold",
                              vacant > 0
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-blue-tint text-brand-blue",
                            )}
                          >
                            {occ}/{cap} Beds
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {rm.block_name} · Floor {rm.floor} · {formatRoomType(rm.room_type)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Active Resident Directory */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-navy-900">
              Active Student Allocations ({filteredResidents.length})
            </h2>
            {allocLoading && <Loader2 className="size-4 animate-spin text-lpu-orange" />}
          </div>
          {filteredResidents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
              No active student allocations found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Reg. No.</th>
                    <th className="py-2 pr-3">Hostel / Block</th>
                    <th className="py-2 pr-3">Room</th>
                    <th className="py-2">Allocated Since</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredResidents.map((alloc) => (
                    <tr key={alloc.id} className="hover:bg-blue-wash/40">
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-navy-900">{alloc.student_name}</p>
                        <p className="text-[11px] text-muted-foreground">{alloc.student_email}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-navy-900">
                        {alloc.student_reg_no || "—"}
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {alloc.hostel_code} · {alloc.block_name}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-brand-blue">{alloc.room_number}</td>
                      <td className="py-2.5 text-muted-foreground">
                        {formatDateTime(alloc.allocated_at, "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
