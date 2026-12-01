import { api } from "./api";

export const authService = {
  async login(payload) {
    return (await api.post("/api/auth/login/", payload)).data;
  },
  async register(payload) {
    return (await api.post("/api/auth/register/", payload)).data;
  },
  async verifyRegistrationOtp({ email, otp }) {
    return (await api.post("/api/auth/register/verify-otp/", { email, otp })).data;
  },
  async resendRegistrationOtp(email) {
    return (await api.post("/api/auth/register/resend-otp/", { email })).data;
  },
  async requestPasswordReset(email) {
    return (await api.post("/api/auth/password-reset/", { email })).data;
  },
  async verifyResetOtp({ email, otp }) {
    return (await api.post("/api/auth/password-reset/verify-otp/", { email, otp })).data;
  },
  async confirmPasswordReset({ email, otp, resetToken, newPassword }) {
    return (
      await api.post("/api/auth/password-reset/confirm/", {
        email,
        otp,
        reset_token: resetToken,
        new_password: newPassword,
      })
    ).data;
  },
  async logout(refresh) {
    if (refresh) {
      await api.post("/api/auth/logout/", { refresh });
    }
  },
  async getProfile() {
    return (await api.get("/api/auth/profile/")).data;
  },
  async updateProfile(payload) {
    return (await api.patch("/api/auth/profile/", payload)).data;
  },
  async changePassword(payload) {
    return (await api.post("/api/auth/change-password/", payload)).data;
  },
  async listUsers(params = {}) {
    return (await api.get("/api/auth/users/", { params })).data;
  },
  async createUser(payload) {
    return (await api.post("/api/auth/users/", payload)).data;
  },
  async updateUserRole(userId, payload) {
    return (await api.patch(`/api/auth/users/${userId}/role/`, payload)).data;
  },
};
