import { api } from "./api";

export const notificationService = {
  async submitContact(payload) {
    return (await api.post("/api/contact/", payload)).data;
  },
  async listNotifications(params = {}) {
    return (await api.get("/api/notifications/", { params })).data;
  },
  async markRead(id) {
    return (await api.patch(`/api/notifications/${id}/read/`)).data;
  },
  async markAllRead() {
    return (await api.post("/api/notifications/mark-all-read/")).data;
  },
};
