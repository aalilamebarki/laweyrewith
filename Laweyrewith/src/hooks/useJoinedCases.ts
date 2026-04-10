import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { CaseRecord } from '@/hooks/useCases';

export const useJoinedCases = (caseId: string | undefined) => {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();

  const query = useQuery<CaseRecord[]>({
    queryKey: ['joined_cases', caseId, userId],
    queryFn: async () => {
      if (!caseId || !userId) return [];
      const res = await apiGet<{ data: CaseRecord[] }>(`/api/crud/cases/${caseId}/joined`);
      return res.data || [];
    },
    enabled: !!caseId && !!userId,
  });

  const joinMut = useMutation({
    mutationFn: (childCaseId: string) =>
      apiPost(`/api/crud/cases/${childCaseId}/join`, { joinToCaseId: caseId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['joined_cases', caseId] });
      qc.invalidateQueries({ queryKey: ['cases_paginated'] });
      qc.invalidateQueries({ queryKey: ['cases_by_court'] });
    },
  });

  const unjoinMut = useMutation({
    mutationFn: (childCaseId: string) =>
      apiDelete(`/api/crud/cases/${childCaseId}/join`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['joined_cases', caseId] });
      qc.invalidateQueries({ queryKey: ['cases_paginated'] });
      qc.invalidateQueries({ queryKey: ['cases_by_court'] });
    },
  });

  return {
    joinedCases: query.data ?? [],
    loading: query.isLoading,
    refetch: query.refetch,
    joinCase: joinMut.mutateAsync,
    unjoinCase: unjoinMut.mutateAsync,
    isJoining: joinMut.isPending,
    isUnjoining: unjoinMut.isPending,
  };
};
