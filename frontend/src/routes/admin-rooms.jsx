import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { BedDouble, CheckCircle2, Loader2, Plus, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { extractApiError, formatRoomType, summarizeOccupancy } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/admin-rooms")({
  head: () => ({
    meta: [
      { title: "Rooms, Beds & Allocations – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminRoomsPage,
});

function AdminRoomsPage() {
  const user = useLiveProfile();
  const queryClient = useQueryClient();

  const [hostelFilter, setHostelFilter] = useState("");
  const [search, setSearch] = useState("");
  const [newRoom, setNewRoom] = useState({
    block: "",
    room_number: "",
    floor: 1,
    capacity: 2,
    room_type: "DOUBLE",
  });
  const [allocForm, setAllocForm] = useState({
    student: "",
    room: "",
  });

  const { data: hostels } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: blocks } = useQuery({
    queryKey: ["blocks", "all"],
    queryFn: () => hostelService.listBlocks(),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: rooms, isLoading: roomsLoading } = useQuery({
    queryKey: ["admin-rooms-list", hostelFilter || "ALL"],
    queryFn: () => hostelService.listRooms(hostelFilter ? { hostel_code: hostelFilter } : {}),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: allocations, isLoading: allocLoading } = useQuery({
    queryKey: ["admin-allocations-active"],
    queryFn: () => hostelService.listAllocations({ status: "ACTIVE" }),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: studentUsers } = useQuery({
    queryKey: ["admin-students-list"],
    queryFn: () => authService.listUsers({ role: "STUDENT" }),
    enabled: Boolean(user),
    retry: false,
  });

  const hostelsList = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);
  const blocksList = useMemo(() => (Array.isArray(blocks) ? blocks : []), [blocks]);
  const allocationsList = useMemo(
    () => (Array.isArray(allocations) ? allocations : []),
    [allocations],
  );
  const studentsList = useMemo(
    () => (Array.isArray(studentUsers) ? studentUsers : []),
    [studentUsers],
  );

  const occupancy = useMemo(() => summarizeOccupancy(rooms), [rooms]);

  const allocatedStudentIds = useMemo(
    () => new Set(allocationsList.map((a) => a.student)),
    [allocationsList],
  );
  const unallocatedStudents = useMemo(
    () => studentsList.filter((s) => s.is_active && !allocatedStudentIds.has(s.id)),
    [studentsList, allocatedStudentIds],
  );
  const roomsWithSpace = useMemo(
    () => occupancy.rooms.filter((r) => r.is_active && (r.occupied_beds || 0) < (r.capacity || 0)),
    [occupancy.rooms],
  );

  const effectiveBlockId = newRoom.block || String(blocksList[0]?.id ?? "");
  const effectiveStudentId = allocForm.student || String(unallocatedStudents[0]?.id ?? "");
  const effectiveRoomId = allocForm.room || String(roomsWithSpace[0]?.id ?? "");

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return occupancy.rooms;
    return occupancy.rooms.filter(
      (r) =>
        r.room_number.toLowerCase().includes(q) ||
        (r.block_name ?? "").toLowerCase().includes(q) ||
        (r.hostel_code ?? "").toLowerCase().includes(q),
    );
  }, [occupancy.rooms, search]);

  const createRoomMutation = useMutation({
    mutationFn: (payload) => hostelService.createRoom(payload),
    onSuccess: () => {
      toast.success("Room added to hostel inventory.");
      setNewRoom((s) => ({ ...s, room_number: "" }));
      queryClient.invalidateQueries({ queryKey: ["admin-rooms-list"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to create room.")),
  });

  const toggleRoomMutation = useMutation({
    mutationFn: ({ id, is_active }) => hostelService.updateRoom(id, { is_active }),
    onSuccess: () => {
      toast.success("Room operational status updated.");
      queryClient.invalidateQueries({ queryKey: ["admin-rooms-list"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to update room.")),
  });

  const allocateMutation = useMutation({
    mutationFn: (payload) => hostelService.createAllocation(payload),
    onSuccess: () => {
      toast.success("Bed allocated to student safely.");
      setAllocForm({ student: "", room: "" });
      queryClient.invalidateQueries({ queryKey: ["admin-allocations-active"] });
      queryClient.invalidateQueries({ queryKey: ["admin-rooms-list"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Allocation failed.")),
  });

  const releaseMutation = useMutation({
    mutationFn: (allocationId) =>
      hostelService.updateAllocation(allocationId, { status: "CANCELLED" }),
    onSuccess: () => {
      toast.success("Student room allocation released.");
      queryClient.invalidateQueries({ queryKey: ["admin-allocations-active"] });
      queryClient.invalidateQueries({ queryKey: ["admin-rooms-list"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to release allocation.")),
  });

  const handleCreateRoom = (e) => {
    e.preventDefault();
    if (!effectiveBlockId || !newRoom.room_number.trim()) {
      toast.error("Select a block and enter a room number.");
      return;
    }
    createRoomMutation.mutate({
      block: Number(effectiveBlockId),
      room_number: newRoom.room_number.trim().toUpperCase(),
      floor: Number(newRoom.floor) || 0,
      capacity: Math.max(1, Number(newRoom.capacity) || 1),
      room_type: newRoom.room_type,
      is_active: true,
    });
  };

  const handleAllocate = (e) => {
    e.preventDefault();
    if (!effectiveStudentId || !effectiveRoomId) {
      toast.error("Select an unallocated student and a vacant room.");
      return;
    }
    allocateMutation.mutate({
      student: Number(effectiveStudentId),
      room: Number(effectiveRoomId),
    });
  };

  const stats = [
    {
      label: "Filtered Rooms",
      value: occupancy.totalRooms,
      icon: BedDouble,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Total Beds",
      value: occupancy.totalBeds,
      icon: BedDouble,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Active Allocations",
      value: allocationsList.length,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Unallocated Students",
      value: unallocatedStudents.length,
      icon: UserPlus,
      tone: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="Rooms, Beds & Allocations">
      <div className="space-y-4">
        <div className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <h1 className="text-lg font-extrabold text-navy-900">
            Rooms, Beds &amp; Student Allocations
          </h1>
          <p className="text-xs text-muted-foreground">
            Create hostel rooms, manage bed capacity, and assign or release student allocations
            atomically.
          </p>
        </div>

        <OverviewStatGrid stats={stats} />

        {/* Add Room + Assign Student */}
        <div className="grid gap-4 lg:grid-cols-2">
          <form
            onSubmit={handleCreateRoom}
            className="space-y-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm"
          >
            <h2 className="text-sm font-bold text-navy-900">Add New Room</h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-bold text-muted-foreground">
                  Hostel &amp; Block
                </span>
                <select
                  value={effectiveBlockId}
                  onChange={(e) => setNewRoom((s) => ({ ...s, block: e.target.value }))}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                >
                  {blocksList.map((blk) => (
                    <option key={blk.id} value={String(blk.id)}>
                      {blk.hostel_code} · {blk.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground">Room Number</span>
                <input
                  value={newRoom.room_number}
                  onChange={(e) => setNewRoom((s) => ({ ...s, room_number: e.target.value }))}
                  placeholder="Room No. (e.g. B-704)"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground">Room Type</span>
                <select
                  value={newRoom.room_type}
                  onChange={(e) => setNewRoom((s) => ({ ...s, room_type: e.target.value }))}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                >
                  <option value="SINGLE">Single</option>
                  <option value="DOUBLE">Double</option>
                  <option value="TRIPLE">Triple</option>
                  <option value="SHARED">Shared</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground">
                  Floor Number (0 = Ground)
                </span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={newRoom.floor}
                  onChange={(e) => setNewRoom((s) => ({ ...s, floor: e.target.value }))}
                  placeholder="Floor"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground">
                  Bed Capacity (Total Beds)
                </span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={newRoom.capacity}
                  onChange={(e) => setNewRoom((s) => ({ ...s, capacity: e.target.value }))}
                  placeholder="Bed Capacity"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createRoomMutation.isPending || blocksList.length === 0}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-lpu-orange px-4 py-2 text-xs font-bold text-primary-foreground transition hover:brightness-110 disabled:opacity-60"
              >
                <Plus className="size-3.5" />
                <span>Create Room</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={handleAllocate}
            className="space-y-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm"
          >
            <h2 className="text-sm font-bold text-navy-900">Assign Student to Vacant Bed</h2>
            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground">
                  Unallocated Student
                </span>
                <select
                  value={effectiveStudentId}
                  onChange={(e) => setAllocForm((s) => ({ ...s, student: e.target.value }))}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                >
                  {unallocatedStudents.length === 0 ? (
                    <option value="">All active students already hold a room</option>
                  ) : (
                    unallocatedStudents.map((st) => (
                      <option key={st.id} value={String(st.id)}>
                        {st.first_name} {st.last_name} ({st.reg_no || st.email})
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-muted-foreground">
                  Vacant Room Destination
                </span>
                <select
                  value={effectiveRoomId}
                  onChange={(e) => setAllocForm((s) => ({ ...s, room: e.target.value }))}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                >
                  {roomsWithSpace.length === 0 ? (
                    <option value="">No vacant rooms available</option>
                  ) : (
                    roomsWithSpace.map((rm) => (
                      <option key={rm.id} value={String(rm.id)}>
                        {rm.hostel_code} · {rm.room_number} ({rm.occupied_beds}/{rm.capacity} beds)
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={
                  allocateMutation.isPending ||
                  unallocatedStudents.length === 0 ||
                  roomsWithSpace.length === 0
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-navy-800 disabled:opacity-50"
              >
                <UserPlus className="size-3.5" />
                <span>Allocate Bed</span>
              </button>
            </div>
          </form>
        </div>

        {/* Rooms Inventory Table */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold text-navy-900">
              Room Inventory ({filteredRooms.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search room or hostel…"
                  className="rounded-xl border border-input bg-background py-1.5 pr-3 pl-8 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </div>
              <select
                value={hostelFilter}
                onChange={(e) => setHostelFilter(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-1.5 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="">All Hostels</option>
                {hostelsList.map((h) => (
                  <option key={h.id} value={h.code}>
                    {h.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {roomsLoading ? (
            <div className="flex h-32 items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
              <span>Loading rooms…</span>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto pr-1">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {filteredRooms.map((rm) => (
                  <div
                    key={rm.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/45 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-navy-900">
                        {rm.hostel_code} · {rm.room_number}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {rm.block_name} · Floor {rm.floor} · {formatRoomType(rm.room_type)} ·{" "}
                        {rm.occupied_beds}/{rm.capacity}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={toggleRoomMutation.isPending}
                      onClick={() =>
                        toggleRoomMutation.mutate({ id: rm.id, is_active: !rm.is_active })
                      }
                      className={cn(
                        "shrink-0 cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold transition",
                        rm.is_active
                          ? "bg-emerald-50 text-emerald-700 hover:bg-rose-50 hover:text-rose-700"
                          : "bg-slate-200 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700",
                      )}
                    >
                      {rm.is_active ? "Active" : "Paused"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Active Allocations with Release Action */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-navy-900">
              Active Student Allocations ({allocationsList.length})
            </h2>
            {allocLoading && <Loader2 className="size-4 animate-spin text-lpu-orange" />}
          </div>
          <div className="max-h-80 overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[580px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Reg. No.</th>
                  <th className="py-2 pr-3">Room</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {allocationsList.map((a) => (
                  <tr key={a.id} className="hover:bg-blue-wash/40">
                    <td className="py-2 pr-3">
                      <p className="font-bold text-navy-900">{a.student_name}</p>
                      <p className="text-[11px] text-muted-foreground">{a.student_email}</p>
                    </td>
                    <td className="py-2 pr-3 font-mono font-semibold">{a.student_reg_no || "—"}</td>
                    <td className="py-2 pr-3 font-bold text-brand-blue">
                      {a.hostel_code} · {a.room_number}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        disabled={releaseMutation.isPending}
                        onClick={() => releaseMutation.mutate(a.id)}
                        className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      >
                        Release Bed
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}
