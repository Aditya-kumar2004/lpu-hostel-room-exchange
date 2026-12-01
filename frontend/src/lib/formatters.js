/**
 * Shared formatting helpers for student room allocations and activity timestamps.
 */

export function formatRoomType(raw) {
  if (!raw) return "—";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "double") return "Double Sharing";
  if (normalized === "single") return "Single Room";
  if (normalized === "triple") return "Triple Sharing";
  if (normalized === "shared") return "Shared Room";
  return raw;
}

export function deriveBlockLabel(blockName, roomNo) {
  if (blockName) return blockName.replace(/^Block\s+/i, "");
  if (roomNo && roomNo.includes("-")) return roomNo.split("-")[0];
  return "—";
}

export function extractFirstName(user, fallback = "User") {
  if (user?.first_name?.trim()) return user.first_name.trim();
  const full = user?.name?.trim();
  if (!full) return fallback;
  return full.split(/\s+/)[0];
}

export function formatDateTime(value, fallback = "Active session") {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
}

export function extractApiError(err, fallback = "Something went wrong.") {
  if (!err || typeof err !== "object") return fallback;
  const first = Object.values(err).flat()[0];
  return first ? String(first) : fallback;
}

/** Aggregate room capacity and bed occupancy from /api/rooms/ responses. */
export function summarizeOccupancy(rooms) {
  const list = Array.isArray(rooms) ? rooms : [];
  const totalRooms = list.length;
  const totalBeds = list.reduce((sum, r) => sum + (r.capacity || 0), 0);
  const occupiedBeds = list.reduce((sum, r) => sum + (r.occupied_beds || 0), 0);
  const vacantBeds = Math.max(0, totalBeds - occupiedBeds);
  const percentage = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
  return { totalRooms, totalBeds, occupiedBeds, vacantBeds, percentage, rooms: list };
}
