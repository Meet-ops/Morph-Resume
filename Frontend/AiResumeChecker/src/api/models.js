import { apiClient } from "./client";

export const modelsApi = {
  status: async () => {
    const res = await apiClient.get("/models/status");
    return res.data;
  },

  prepareDataset: async () => {
    const res = await apiClient.post("/models/fine-tune/prepare-dataset");
    return res.data;
  },

  startFineTuning: async (payload = {}) => {
    const res = await apiClient.post("/models/fine-tune/start", payload);
    return res.data;
  },

  getFineTuningStatus: async () => {
    const res = await apiClient.get("/models/fine-tune/status");
    return res.data;
  },
};
