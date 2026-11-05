import axios from "axios";

export const apiClient = axios.create({
  baseURL: "/api",
  timeout: 30000,
});

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    // 透出后端错误 msg（如 429 限流 / 413 超限的提示文案），便于上层统一提示
    const msg = error.response?.data?.error;
    if (msg) error.message = msg;
    console.error("API Error:", error);
    return Promise.reject(error);
  },
);
