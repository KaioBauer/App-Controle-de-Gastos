import type {
  AccountDTO,
  AnalysisDTO,
  AskDTO,
  BalanceDaysDTO,
  BillsDTO,
  BudgetsDTO,
  BudgetSuggestionDTO,
  CalendarDTO,
  CardsDTO,
  CategoryDTO,
  CompareDTO,
  GoalDTO,
  ConnectionsDTO,
  ForecastDTO,
  MonthDTO,
  NotificationsDTO,
  NotificationSettingsDTO,
  Period,
  ReportsDTO,
  ReviewGroupDTO,
  RuleDTO,
  SubscriptionsDTO,
  SummaryDTO,
  TransactionDTO,
  TransactionListDTO,
  WeekDTO,
} from '@financas/shared';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { setBadge } from './platform';

export const useSummary = () => useQuery({ queryKey: ['summary'], queryFn: () => api<SummaryDTO>('/summary') });

export const useAnalysis = (period: Period) =>
  useQuery({
    queryKey: ['analysis', period],
    queryFn: () => api<AnalysisDTO>(`/analysis?period=${period}`),
    // Mantém o período anterior na tela enquanto o novo carrega
    placeholderData: keepPreviousData,
  });

export const useBudgets = () => useQuery({ queryKey: ['budgets'], queryFn: () => api<BudgetsDTO>('/budgets') });

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api<CategoryDTO[]>('/categories'), staleTime: 5 * 60_000 });

export interface TxFilters {
  q?: string;
  type?: 'expense' | 'income' | 'transfer';
  unreviewed?: boolean;
  accountId?: string;
  categoryId?: string;
  from?: string;
  to?: string;
}

function filterParams(f: TxFilters, cursor: string | null) {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.type) p.set('type', f.type);
  if (f.unreviewed) p.set('unreviewed', '1');
  if (f.accountId) p.set('accountId', f.accountId);
  if (f.categoryId) p.set('categoryId', f.categoryId);
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  if (cursor) p.set('cursor', cursor);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const useTransactions = (filters: TxFilters = {}) =>
  useInfiniteQuery({
    queryKey: ['transactions', filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<TransactionListDTO>(`/transactions${filterParams(filters, pageParam)}`),
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
  });

export const useAccounts = () =>
  useQuery({ queryKey: ['accounts'], queryFn: () => api<AccountDTO[]>('/accounts'), staleTime: 5 * 60_000 });

export const useSimilar = (id: string | null) =>
  useQuery({
    queryKey: ['similar', id],
    queryFn: () => api<{ count: number; rule: { id: string; category: CategoryDTO } | null }>(`/transactions/${id}/similar`),
    enabled: !!id,
  });

export const useUnreviewedCount = () =>
  useQuery({ queryKey: ['badge'], queryFn: () => api<{ count: number }>('/badge') });

export const useNotifications = () =>
  useQuery({ queryKey: ['notifications', 'list'], queryFn: () => api<NotificationsDTO>('/notifications') });

export const useUnreadNotifications = () =>
  useQuery({ queryKey: ['notifications', 'unread'], queryFn: () => api<{ count: number }>('/notifications/unread') });

export function useReadNotifications() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api('/notifications/read', { method: 'POST', body: { ids } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

/** Limpa (ids nulo = todas) ou traz de volta. */
export function useClearNotifications() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { ids: string[] | null; cleared: boolean }) => api<{ ids: string[] }>('/notifications/clear', { method: 'POST', body }),
    onSuccess: (_r, { ids, cleared }) => {
      // "Limpar tudo" também tira da central de notificações do aparelho
      if (cleared && !ids) void closeShownNotifications();
      return qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

async function closeShownNotifications() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const n of (await reg?.getNotifications()) ?? []) n.close();
  } catch {
    // Navegador sem suporte: a lista do app já foi limpa
  }
}

export const useNotificationSettings = () =>
  useQuery({ queryKey: ['notification-settings'], queryFn: () => api<NotificationSettingsDTO>('/settings/notifications') });

export function useSaveNotificationSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NotificationSettingsDTO) => api<NotificationSettingsDTO>('/settings/notifications', { method: 'PUT', body }),
    // Atualiza na hora (os switches respondem sem esperar o servidor) e desfaz se falhar
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: ['notification-settings'] });
      const previous = qc.getQueryData<NotificationSettingsDTO>(['notification-settings']);
      qc.setQueryData(['notification-settings'], next);
      return { previous };
    },
    onError: (_e, _v, ctx) => ctx?.previous && qc.setQueryData(['notification-settings'], ctx.previous),
    onSuccess: (saved) => qc.setQueryData(['notification-settings'], saved),
  });
}

export const useBills = () => useQuery({ queryKey: ['bills'], queryFn: () => api<BillsDTO>('/bills') });

export interface BillInput {
  name: string;
  amountCents: number | null;
  dueDay: number | null;
  dueDate: string | null;
  categoryId: string | null;
  matchKey?: string | null;
}

export function useSaveBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: BillInput & { id?: string }) =>
      id ? api(`/bills/${id}`, { method: 'PATCH', body }) : api<{ id: string }>('/bills', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bills'] }),
  });
}

export function useBillAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { type: 'pay' | 'unpay' | 'delete'; id: string; period?: string } | { type: 'dismiss'; key: string }) => {
      if (a.type === 'dismiss') return api(`/bills/suggestions/${encodeURIComponent(a.key)}/dismiss`, { method: 'POST' });
      if (a.type === 'pay') return api(`/bills/${a.id}/pay`, { method: 'POST', body: { period: a.period } });
      if (a.type === 'unpay') return api(`/bills/${a.id}/pay/${a.period}`, { method: 'DELETE' });
      return api(`/bills/${a.id}`, { method: 'DELETE' });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bills'] }),
  });
}

/** Fechamento de um mês anterior; null não consulta nada. */
export const useMonth = (month: string | null) =>
  useQuery({
    queryKey: ['month', month],
    queryFn: () => api<MonthDTO>(`/months/${month}`),
    enabled: !!month,
    placeholderData: keepPreviousData,
  });

export const useBalanceDays = (enabled: boolean) =>
  useQuery({ queryKey: ['balance-days'], queryFn: () => api<BalanceDaysDTO>('/balance/days'), enabled });

export const useForecast = () => useQuery({ queryKey: ['forecast'], queryFn: () => api<ForecastDTO>('/forecast') });

export const useCalendar = (month: string) =>
  useQuery({
    queryKey: ['calendar', month],
    queryFn: () => api<CalendarDTO>(`/calendar?month=${month}`),
    placeholderData: keepPreviousData,
  });

export const useSubscriptions = () => useQuery({ queryKey: ['subscriptions'], queryFn: () => api<SubscriptionsDTO>('/subscriptions') });

export const useReviewGroups = () =>
  useQuery({ queryKey: ['review-groups'], queryFn: () => api<{ groups: ReviewGroupDTO[] }>('/review-groups') });

export const useBudgetSuggestions = (enabled: boolean) =>
  useQuery({ queryKey: ['budget-suggestions'], queryFn: () => api<BudgetSuggestionDTO[]>('/budgets/suggestions'), enabled });

export const useWeek = () => useQuery({ queryKey: ['week'], queryFn: () => api<WeekDTO>('/week') });

export const useAsk = () => useMutation({ mutationFn: (q: string) => api<AskDTO>(`/ask?q=${encodeURIComponent(q)}`) });

export const useReports = () => useQuery({ queryKey: ['reports'], queryFn: () => api<ReportsDTO>('/reports') });

export const useCompare = (a: string, b: string) =>
  useQuery({
    queryKey: ['compare', a, b],
    queryFn: () => api<CompareDTO>(`/reports/compare?a=${a}&b=${b}`),
    placeholderData: keepPreviousData,
  });

export const useGoals = () => useQuery({ queryKey: ['goals'], queryFn: () => api<GoalDTO[]>('/goals') });

export function useGoalAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      a:
        | { type: 'save'; id?: string; name: string; targetCents: number; deadline: string | null }
        | { type: 'delete'; id: string }
        | { type: 'contribute'; id: string; amountCents: number; kind: 'deposit' | 'withdraw' }
        | { type: 'undo'; id: string; contributionId: string },
    ) => {
      if (a.type === 'save') {
        const body = { name: a.name, targetCents: a.targetCents, deadline: a.deadline };
        return a.id ? api(`/goals/${a.id}`, { method: 'PATCH', body }) : api('/goals', { method: 'POST', body });
      }
      if (a.type === 'delete') return api(`/goals/${a.id}`, { method: 'DELETE' });
      if (a.type === 'contribute') return api(`/goals/${a.id}/contributions`, { method: 'POST', body: { amountCents: a.amountCents, kind: a.kind } });
      return api(`/goals/${a.id}/contributions/${a.contributionId}`, { method: 'DELETE' });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['goals'] }),
  });
}

export function useCategoryAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      a:
        | { type: 'create'; name: string; icon: string; kind: 'EXPENSE' | 'INCOME' }
        | { type: 'update'; id: string; name: string; icon: string }
        | { type: 'delete'; id: string },
    ): Promise<{ id?: string; uncategorized?: number }> => {
      if (a.type === 'create') return api('/categories', { method: 'POST', body: { name: a.name, icon: a.icon, kind: a.kind } });
      if (a.type === 'update') return api(`/categories/${a.id}`, { method: 'PATCH', body: { name: a.name, icon: a.icon } });
      return api(`/categories/${a.id}`, { method: 'DELETE' });
    },
    // Nome/ícone aparecem em quase todas as telas
    onSuccess: () => qc.invalidateQueries(),
  });
}

export const useRules = () => useQuery({ queryKey: ['rules'], queryFn: () => api<RuleDTO[]>('/rules') });

/** Atualiza o número no ícone depois de revisar transações. */
async function refreshBadge() {
  const { count } = await api<{ count: number }>('/badge').catch(() => ({ count: 0 }));
  await setBadge(count);
}

/**
 * Tudo que depende de transações ou orçamentos é recarregado após uma mudança.
 * Roda em segundo plano (sem await): a tela responde na hora em vez de esperar os refetches.
 */
function useInvalidateFinance() {
  const qc = useQueryClient();
  return () => {
    void Promise.all([
      ...['summary', 'analysis', 'budgets', 'transactions', 'cards', 'bill', 'bills', 'similar', 'rules', 'badge', 'reports', 'compare',
        'month', 'notifications', 'balance-days', 'forecast', 'calendar', 'subscriptions', 'review-groups', 'budget-suggestions', 'week'].map((key) =>
        qc.invalidateQueries({ queryKey: [key] }),
      ),
      refreshBadge(),
    ]);
  };
}

export function useCreateTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (body: { amountCents: number; categoryId: string; kind?: 'expense' | 'income'; description?: string; localDate?: string }) =>
      api<TransactionDTO>('/transactions', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useUpdateTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; notes?: string | null; tags?: string[]; reviewed?: boolean; ignored?: boolean; split?: { categoryId: string; cents: number } | null; amountCents?: number; kind?: 'expense' | 'income'; description?: string; localDate?: string }) =>
      api<TransactionDTO>(`/transactions/${id}`, { method: 'PATCH', body }),
    onSuccess: invalidate,
  });
}

export function useRecategorize() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; categoryId: string; applyToSimilar: boolean; createRule: boolean }) =>
      api<{ transaction: TransactionDTO; similarUpdated: number; ruleCreated: boolean }>(`/transactions/${id}/recategorize`, {
        method: 'POST',
        body,
      }),
    onSuccess: invalidate,
  });
}

export function useReview() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (body: { ids: string[]; reviewed?: boolean } | { all: true }) => api<{ updated: number }>('/transactions/review', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (id: string) => api(`/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: (_r, id) => {
      // A transação não existe mais: não tenta recarregar as "parecidas" dela
      qc.removeQueries({ queryKey: ['similar', id] });
      invalidate();
    },
  });
}

export function useDeleteRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/rules/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  });
}

export const useCards = () => useQuery({ queryKey: ['cards'], queryFn: () => api<CardsDTO>('/cards') });

export const useBillTransactions = (billId: string | null) =>
  useQuery({
    queryKey: ['bill', billId],
    queryFn: () => api<{ items: TransactionDTO[] }>(`/cards/bills/${billId}`),
    enabled: !!billId,
  });

export const useConnections = () =>
  useQuery({ queryKey: ['connections'], queryFn: () => api<ConnectionsDTO>('/pluggy/connections') });

/** Mudanças nas conexões trazem contas e transações novas: recarrega tudo. */
function useInvalidateAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}

export function useAddConnection() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (itemId: string) =>
      api<{ itemId: string; created?: number; error?: string }>('/pluggy/connections', { method: 'POST', body: { itemId } }),
    onSettled: invalidate,
  });
}

export function useSyncConnection() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (itemId: string) => api<{ created: number }>(`/pluggy/connections/${itemId}/sync`, { method: 'POST' }),
    onSettled: invalidate,
  });
}

export function useRemoveConnection() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (itemId: string) => api(`/pluggy/connections/${itemId}`, { method: 'DELETE' }),
    onSettled: invalidate,
  });
}

export function useRegisterWebhook() {
  return useMutation({ mutationFn: () => api<{ url: string }>('/pluggy/webhook', { method: 'POST' }) });
}

export function useSetBudget() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ categoryId, limitCents }: { categoryId: string; limitCents: number }) =>
      api(`/budgets/${categoryId}`, { method: 'PUT', body: { limitCents } }),
    onSuccess: invalidate,
  });
}

export function useDeleteBudget() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (categoryId: string) => api(`/budgets/${categoryId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
