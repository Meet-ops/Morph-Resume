import { apiClient } from "./client";

export const applicationsApi = {
  list: async (params = {}) => {
    const res = await apiClient.get("/applications", { params });
    return res.data;
  },

  stats: async () => {
    const res = await apiClient.get("/applications/stats");
    return res.data;
  },

  getById: async (id) => {
    const res = await apiClient.get(`/applications/${id}`);
    return res.data;
  },

  create: async (data) => {
    const res = await apiClient.post("/applications", data);
    return res.data;
  },

  trackAndMatch: async (data) => {
    const res = await apiClient.post("/applications/track-and-match", data);
    return res.data;
  },

  update: async (id, data) => {
    const res = await apiClient.patch(`/applications/${id}`, data);
    return res.data;
  },

  delete: async (id) => {
    const res = await apiClient.delete(`/applications/${id}`);
    return res.data;
  },
};
