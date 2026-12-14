import { apiClient } from "./client";

export const jobsApi = {
  scrape: async (url) => {
    const res = await apiClient.post("/jobs/scrape", { url });
    return res.data;
  },

  match: async (payload) => {
    const res = await apiClient.post("/jobs/match", payload);
    return res.data;
  },
};
