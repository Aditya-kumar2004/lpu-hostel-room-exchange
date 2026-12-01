export const HOSTELS = [
  { code: "BH-1", label: "BH-1 (Boys Hostel 1)" },
  { code: "BH-2", label: "BH-2 (Boys Hostel 2)" },
  { code: "BH-3", label: "BH-3 (Boys Hostel 3)" },
  { code: "BH-4", label: "BH-4 (Boys Hostel 4)" },
  { code: "BH-5", label: "BH-5 (Boys Hostel 5)" },
  { code: "BH-6", label: "BH-6 (Boys Hostel 6)" },
  { code: "GH-1", label: "GH-1 (Girls Hostel 1)" },
  { code: "GH-2", label: "GH-2 (Girls Hostel 2)" },
  { code: "GH-3", label: "GH-3 (Girls Hostel 3)" },
  { code: "GH-4", label: "GH-4 (Girls Hostel 4)" },
];

export const ROLE_META = {
  STUDENT: {
    label: "Student",
    home: "/student",
    description: "Create exchange requests, review matches and accept proposals.",
  },
  WARDEN: {
    label: "Warden",
    home: "/warden",
    description: "Approve or reject proposals for your assigned hostel with remarks.",
  },
  CHIEF_WARDEN: {
    label: "Chief Warden",
    home: "/chief-warden",
    description: "Oversee cross-hostel exchanges and monitor warden activity.",
  },
  HOSTEL_ADMIN: {
    label: "Hostel Admin",
    home: "/admin",
    description: "Configure policies, hostels, rooms, beds and user roles.",
  },
  DEAN: {
    label: "Dean",
    home: "/dean",
    description: "Read-only analytics on exchange volume, outcomes and timing.",
  },
};

export const DEMO_USERS = [
  {
    id: 1,
    name: "Rahul Sharma",
    email: "rahul.12215678@lpu.in",
    regNo: "12215678",
    role: "STUDENT",
    hostel: "BH-4",
    room: "B-214",
    password: "demo123",
  },
  {
    id: 2,
    name: "Dr. Meenakshi Rao",
    email: "warden.bh4@lpu.co.in",
    regNo: "W1042",
    role: "WARDEN",
    hostel: "BH-4",
    password: "demo123",
  },
  {
    id: 3,
    name: "Prof. Harpreet Singh",
    email: "chief.warden@lpu.co.in",
    regNo: "CW001",
    role: "CHIEF_WARDEN",
    password: "demo123",
  },
  {
    id: 4,
    name: "Ankit Verma",
    email: "hostel.admin@lpu.co.in",
    regNo: "HA007",
    role: "HOSTEL_ADMIN",
    password: "demo123",
  },
  {
    id: 5,
    name: "Dr. Sanjay Kapoor",
    email: "dean.students@lpu.co.in",
    regNo: "D0001",
    role: "DEAN",
    password: "demo123",
  },
];

export const NOTIFICATIONS = [
  {
    id: 1,
    title: "New 3-party match found",
    body: "A rotation with Aman (BH-2) and Priya (GH-1) is available.",
    time: "10 min ago",
    read: false,
  },
  {
    id: 2,
    title: "Proposal accepted by Aman",
    body: "Waiting on 1 more participant before warden review.",
    time: "2 hours ago",
    read: false,
  },
  {
    id: 3,
    title: "Request expires in 3 days",
    body: "Your exchange request #ER-1042 expires on 2 Dec 2026.",
    time: "Yesterday",
    read: true,
  },
];
