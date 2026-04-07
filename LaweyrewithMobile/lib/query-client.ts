import { QueryClient } from "@tanstack/react-query";
import { apiRequest, getServerUrl } from "@/lib/api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export function getApiUrl(): string {
  return "";
}

export { apiRequest };
