/** Static metadata for the four portal roles. */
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
};
