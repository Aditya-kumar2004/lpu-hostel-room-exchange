import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatRoomType } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { hostelService } from "@/services/hostelService";

/** Reusable slide-over drawer displaying live hostel rooms and bed occupancy from PostgreSQL. */
export function RoomDirectorySheet({
  open,
  onOpenChange,
  hostels = [],
  defaultHostelCode = "",
  lockHostelFilter = false,
  highlightRoomNumber = "",
  title = "Available Hostel Rooms",
  description = "Live room inventory from LPU Hostel Database. Filter by hostel or search by room number and type.",
}) {
  const locked = Boolean(lockHostelFilter && defaultHostelCode);
  const [hostelFilter, setHostelFilter] = useState(defaultHostelCode);
  const [roomSearch, setRoomSearch] = useState("");

  useEffect(() => {
    if (open) {
      setHostelFilter(defaultHostelCode);
    }
  }, [open, defaultHostelCode]);

  const { data: rooms, isLoading } = useQuery({
    queryKey: ["rooms", hostelFilter || "ALL"],
    queryFn: () =>
      hostelService.listRooms(
        hostelFilter ? { hostel_code: hostelFilter, is_active: true } : { is_active: true },
      ),
    enabled: Boolean(open),
    retry: false,
  });

  const filteredRooms = useMemo(() => {
    if (!Array.isArray(rooms)) return [];
    const term = roomSearch.trim().toLowerCase();
    if (!term) return rooms;
    return rooms.filter(
      (r) =>
        r.room_number.toLowerCase().includes(term) ||
        r.hostel_code.toLowerCase().includes(term) ||
        r.room_type.toLowerCase().includes(term) ||
        r.block_name.toLowerCase().includes(term),
    );
  }, [rooms, roomSearch]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="text-navy-900">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="directory-hostel-filter"
              className="mb-1 block text-xs font-bold text-navy-900"
            >
              Filter Hostel
            </label>
            <select
              id="directory-hostel-filter"
              value={hostelFilter}
              disabled={locked}
              onChange={(e) => setHostelFilter(e.target.value)}
              className={cn(
                "w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring",
                locked && "cursor-not-allowed bg-muted text-muted-foreground",
              )}
            >
              {locked ? (
                <option value={defaultHostelCode}>Assigned Hostel ({defaultHostelCode})</option>
              ) : (
                <>
                  <option value="">All Hostels</option>
                  {Array.isArray(hostels) &&
                    hostels.map((h) => (
                      <option key={h.id} value={h.code}>
                        {h.code} — {h.name}
                      </option>
                    ))}
                </>
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="directory-room-search"
              className="mb-1 block text-xs font-bold text-navy-900"
            >
              Search Rooms
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="directory-room-search"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder="Room no, block, type…"
                className="w-full rounded-xl border border-input bg-background py-2 pr-3 pl-9 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {isLoading ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
              <span>Loading rooms from PostgreSQL…</span>
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/60 px-4 py-10 text-center text-sm text-muted-foreground">
              No rooms match your filter.
            </div>
          ) : (
            filteredRooms.map((room) => {
              const openBeds = Math.max(0, room.capacity - room.occupied_beds);
              const isCurrent =
                Boolean(highlightRoomNumber) &&
                room.room_number.toUpperCase() === highlightRoomNumber.toUpperCase();
              return (
                <div
                  key={room.id}
                  className={cn(
                    "rounded-xl border border-border/90 bg-card p-4 shadow-xs",
                    isCurrent && "border-lpu-orange/50 bg-lpu-orange/5",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-navy-900">
                          {room.hostel_code} · {room.room_number}
                        </span>
                        {isCurrent && (
                          <span className="rounded-full bg-lpu-orange/15 px-2 py-0.5 text-[10px] font-bold text-lpu-orange">
                            Your Room
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {room.hostel_name} · {room.block_name} · Floor {room.floor}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        openBeds > 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-blue-tint text-brand-blue",
                      )}
                    >
                      {openBeds > 0 ? `${openBeds} bed open` : "Full"}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                    <span>Type: {formatRoomType(room.room_type)}</span>
                    <span>
                      Occupancy: {room.occupied_beds} / {room.capacity}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
