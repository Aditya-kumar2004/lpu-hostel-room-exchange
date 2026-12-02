import { api } from "./api";

export const hostelService = {
  async listHostels({ isActive = true } = {}) {
    return (await api.get("/api/hostels/", { params: { is_active: isActive } })).data;
  },
  async createHostel(payload) {
    return (await api.post("/api/hostels/", payload)).data;
  },
  async updateHostel(id, payload) {
    return (await api.patch(`/api/hostels/${id}/`, payload)).data;
  },
  async listBlocks(params = {}) {
    return (await api.get("/api/blocks/", { params })).data;
  },
  async createBlock(payload) {
    return (await api.post("/api/blocks/", payload)).data;
  },
  async listRooms(params = {}) {
    return (await api.get("/api/rooms/", { params })).data;
  },
  async createRoom(payload) {
    return (await api.post("/api/rooms/", payload)).data;
  },
  async updateRoom(id, payload) {
    return (await api.patch(`/api/rooms/${id}/`, payload)).data;
  },
  async listAllocations(params = {}) {
    return (
      await api.get("/api/allocations/", {
        params: { status: "ACTIVE", ...params },
      })
    ).data;
  },
  async createAllocation(payload) {
    return (await api.post("/api/allocations/", payload)).data;
  },
  async updateAllocation(id, payload) {
    return (await api.patch(`/api/allocations/${id}/`, payload)).data;
  },
  async listMyAllocations() {
    return this.listAllocations({ mine: "true" });
  },
};
