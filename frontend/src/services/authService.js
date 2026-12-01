import { api, USE_MOCK } from "./api";
import { mockApi } from "./mockApi";
import { DEMO_USERS } from "@/mocks/users";

const registeredMockUsers = [];
const mockPasswordOverrides = new Map();
const MOCK_RESET_OTP = "123456";

function resolveMockPassword(user) {
  return mockPasswordOverrides.get(user.email.toLowerCase()) ?? user.password;
}

export const authService = {
  async login(payload) {
    if (!USE_MOCK) return (await api.post("/api/auth/login/", payload)).data; // REAL CALL
    const id = payload.identifier.trim().toLowerCase();
    const allUsers = [...DEMO_USERS, ...registeredMockUsers];
    const match = allUsers.find(
      (u) => (u.email === id || u.regNo.toLowerCase() === id) && u.role === payload.role,
    );
    if (!match || resolveMockPassword(match) !== payload.password) {
      await mockApi(null, { delay: 500 });
      throw { non_field_errors: ["Invalid credentials for the selected role."] };
    }
    const { password: _pw, ...user } = match;
    return mockApi({ access: `mock-access-${user.id}`, refresh: `mock-refresh-${user.id}`, user });
  },
  async register(payload) {
    if (!USE_MOCK) return (await api.post("/api/auth/register/", payload)).data; // REAL CALL
    const email = payload.email.trim().toLowerCase();
    const regNo = payload.regNo.trim().toLowerCase();
    const allUsers = [...DEMO_USERS, ...registeredMockUsers];
    const exists = allUsers.some(
      (u) => u.email.toLowerCase() === email || u.regNo.toLowerCase() === regNo,
    );
    if (exists) {
      await mockApi(null, { delay: 400 });
      throw {
        email: ["An account with this university email or registration number already exists."],
      };
    }
    const newUser = {
      id: allUsers.length + 1,
      name: payload.fullName.trim(),
      email,
      regNo: payload.regNo.trim(),
      mobile: payload.mobile.trim(),
      role: payload.role,
      ...(payload.hostel ? { hostel: payload.hostel } : {}),
      ...(payload.room ? { room: payload.room.trim().toUpperCase() } : {}),
    };
    registeredMockUsers.push({ ...newUser, password: payload.password });
    return mockApi({
      access: `mock-access-${newUser.id}`,
      refresh: `mock-refresh-${newUser.id}`,
      user: newUser,
    });
  },
  async requestPasswordReset(email) {
    if (!USE_MOCK) return (await api.post("/api/auth/password-reset/", { email })).data; // REAL CALL
    return mockApi({
      detail: `We've sent a 6-digit verification code to ${email}.`,
      demoOtp: MOCK_RESET_OTP,
    });
  },
  async verifyResetOtp({ email, otp }) {
    if (!USE_MOCK) {
      return (await api.post("/api/auth/password-reset/verify-otp/", { email, otp })).data; // REAL CALL
    }
    if (otp.trim() !== MOCK_RESET_OTP) {
      await mockApi(null, { delay: 400 });
      throw { otp: [`Invalid verification code. Use ${MOCK_RESET_OTP} in demo mode.`] };
    }
    return mockApi({ verified: true, resetToken: "mock-reset-token" });
  },
  async confirmPasswordReset({ email, otp, resetToken, newPassword }) {
    if (!USE_MOCK) {
      return (
        await api.post("/api/auth/password-reset/confirm/", {
          email,
          otp,
          reset_token: resetToken,
          new_password: newPassword,
        })
      ).data; // REAL CALL
    }
    mockPasswordOverrides.set(email.trim().toLowerCase(), newPassword);
    return mockApi({ detail: "Password updated successfully." });
  },
};
