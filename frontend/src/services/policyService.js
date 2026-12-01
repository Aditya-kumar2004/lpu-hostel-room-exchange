import { api } from "./api";

export const policyService = {
  async getPolicyConfig() {
    return (await api.get("/api/policies/config/")).data;
  },
  async updatePolicyConfig(payload) {
    return (await api.patch("/api/policies/config/", payload)).data;
  },
  async listStudentStandings(params = {}) {
    return (await api.get("/api/policies/standings/", { params })).data;
  },
  async updateStudentStanding(studentId, payload) {
    return (await api.patch(`/api/policies/standings/${studentId}/`, payload)).data;
  },
};
