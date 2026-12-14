import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { modelsApi } from "@/api/models";

export function useModelStatus() {
  return useQuery({
    queryKey: ["model-status"],
    queryFn: () => modelsApi.status(),
  });
}

export function useFineTuningStatus() {
  return useQuery({
    queryKey: ["fine-tuning-status"],
    queryFn: () => modelsApi.getFineTuningStatus(),
    refetchInterval: (query) => {
      const status = query.state.data?.status?.status;
      return status === "training" || status === "preparing" ? 3000 : false;
    },
  });
}

export function usePrepareDataset() {
  return useMutation({
    mutationFn: () => modelsApi.prepareDataset(),
  });
}

export function useStartFineTuning() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => modelsApi.startFineTuning(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fine-tuning-status"] });
    },
  });
}
