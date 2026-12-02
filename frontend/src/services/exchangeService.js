import { api } from "./api";

export const exchangeService = {
  async getMyEligibility(params = {}) {
    return (await api.get("/api/exchanges/eligibility/", { params })).data;
  },
  async checkEligibility(payload) {
    return (await api.post("/api/exchanges/eligibility/", payload)).data;
  },
  async listRequests(params = {}) {
    return (await api.get("/api/exchanges/requests/", { params })).data;
  },
  async createRequest(payload) {
    return (await api.post("/api/exchanges/requests/", payload)).data;
  },
  async updateRequest(id, payload) {
    return (await api.patch(`/api/exchanges/requests/${id}/`, payload)).data;
  },
  async withdrawRequest(id) {
    return (await api.post(`/api/exchanges/requests/${id}/withdraw/`)).data;
  },
  async approveOpenRequest(id, payload) {
    return (await api.post(`/api/exchanges/requests/${id}/approve/`, payload)).data;
  },
  async rejectOpenRequest(id, payload) {
    return (await api.post(`/api/exchanges/requests/${id}/reject/`, payload)).data;
  },
  async runMatchingEngine(payload = { dry_run: false }) {
    return (await api.post("/api/exchanges/matching/run/", payload)).data;
  },
  async listProposals(params = {}) {
    return (await api.get("/api/exchanges/proposals/", { params })).data;
  },
  async acceptProposal(id, payload = {}) {
    return (await api.post(`/api/exchanges/proposals/${id}/accept/`, payload)).data;
  },
  async declineProposal(id, payload = {}) {
    return (await api.post(`/api/exchanges/proposals/${id}/decline/`, payload)).data;
  },
  async approveProposal(id, payload) {
    return (await api.post(`/api/exchanges/proposals/${id}/approve/`, payload)).data;
  },
  async rejectProposal(id, payload) {
    return (await api.post(`/api/exchanges/proposals/${id}/reject/`, payload)).data;
  },
  async escalateProposal(id, payload) {
    return (await api.post(`/api/exchanges/proposals/${id}/escalate/`, payload)).data;
  },
  async listApprovalRecords(params = {}) {
    return (await api.get("/api/exchanges/approvals/", { params })).data;
  },
  async listTransfers(params = {}) {
    return (await api.get("/api/exchanges/transfers/", { params })).data;
  },
  async listAuditLogs(params = {}) {
    return (await api.get("/api/exchanges/audit-logs/", { params })).data;
  },
  async getAnalytics() {
    return (await api.get("/api/exchanges/analytics/")).data;
  },
};
