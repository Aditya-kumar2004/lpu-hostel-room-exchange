import { formatRoomType } from "./formatters";

function escapeCsvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

/** Trigger a CSV file download from an array of cell arrays. */
export function downloadCsv(filename, rows) {
  const csvContent = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Build and download a hostel room occupancy + student allocation CSV report. */
export function downloadOccupancyReportCsv({
  prefix = "occupancy",
  scope = "all",
  rooms = [],
  allocations = [],
}) {
  const header = [
    "Hostel",
    "Block",
    "Room",
    "Type",
    "Floor",
    "Occupied Beds",
    "Capacity",
    "Open Beds",
  ];
  const roomRows = rooms.map((r) => [
    r.hostel_code,
    r.block_name,
    r.room_number,
    formatRoomType(r.room_type),
    r.floor,
    r.occupied_beds,
    r.capacity,
    Math.max(0, r.capacity - r.occupied_beds),
  ]);
  const spacer = ["", "", "", "", "", "", "", ""];
  const allocHeader = [
    "Student Name",
    "Reg No",
    "Email",
    "Hostel",
    "Block",
    "Room",
    "Status",
    "Allocated At",
  ];
  const allocRows = allocations.map((a) => [
    a.student_name,
    a.student_reg_no ?? "",
    a.student_email,
    a.hostel_code,
    a.block_name,
    a.room_number,
    a.status,
    a.allocated_at,
  ]);
  downloadCsv(`${prefix}-${String(scope).toLowerCase()}.csv`, [
    header,
    ...roomRows,
    spacer,
    allocHeader,
    ...allocRows,
  ]);
}

/** Build and download a permanent transfer-ledger CSV report. */
export function downloadTransferRecordsCsv({ scope = "all", transfers = [] }) {
  const header = [
    "Transfer Code",
    "Proposal Code",
    "Cycle Type",
    "Student Name",
    "Reg No",
    "From Hostel",
    "From Room",
    "To Hostel",
    "To Room",
    "Approved By",
    "Approver Role",
    "Remarks",
    "Transferred At",
  ];
  const rows = transfers.map((t) => [
    t.transfer_code,
    t.proposal_code,
    t.proposal_type,
    t.student_name,
    t.student_reg_no ?? "",
    t.from_room_detail?.hostel_code ?? "",
    t.from_room_detail?.room_number ?? "",
    t.to_room_detail?.hostel_code ?? "",
    t.to_room_detail?.room_number ?? "",
    t.approved_by_name ?? "",
    t.approved_by_role ?? "",
    t.approval_remarks ?? "",
    t.transferred_at,
  ]);
  downloadCsv(`transfer-records-${String(scope).toLowerCase()}.csv`, [header, ...rows]);
}
