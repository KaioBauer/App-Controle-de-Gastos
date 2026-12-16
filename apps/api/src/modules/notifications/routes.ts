import type { NotificationsDTO, NotificationSettingsDTO } from '@financas/shared';
import type { NotificationSettings } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentUserId, prisma } from '../../lib/db';
import { requireAuth } from '../../plugins/session';
import { getSettings } from './service';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const body = z.object({
  newTransaction: z.boolean(),
  newTransactionMinCents: z.number().int().min(0).max(100_000_00),
  budget: z.boolean(),
  billsDue: z.boolean(),
  lowBalance: z.boolean(),
  lowBalanceCents: z.number().int().min(0).max(100_000_00),
  unusualSpending: z.boolean(),
  weeklySummary: z.boolean(),
  monthlySummary: z.boolean(),
  syncErrors: z.boolean(),
  quietStart: z.string().regex(HHMM).nullable(),
  quietEnd: z.string().regex(HHMM).nullable(),
});

/** A tela mostra os mais recentes; "Limpar tudo" vale também para os que passam disso */
const LIST_MAX = 200;
const idList = z.array(z.string().max(64)).min(1);

function toDTO(s: NotificationSettings): NotificationSettingsDTO {
  return {
    newTransaction: s.newTransaction,
    newTransactionMinCents: Number(s.newTransactionMin),
    budget: s.budget,
    billsDue: s.billsDue,
    lowBalance: s.lowBalance,
    lowBalanceCents: Number(s.lowBalanceCents),
    unusualSpending: s.unusualSpending,
    weeklySummary: s.weeklySummary,
    monthlySummary: s.monthlySummary,
    syncErrors: s.syncErrors,
    quietStart: s.quietStart,
    quietEnd: s.quietEnd,
  };
}

export async function notificationRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);

  app.get('/notifications', async (): Promise<NotificationsDTO> => {
    const rows = await prisma.notificationOutbox.findMany({ where: { clearedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: LIST_MAX });
    return {
      items: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, url: n.url, createdAt: n.createdAt.toISOString(), read: n.readAt !== null })),
    };
  });

  app.get('/notifications/unread', async () => ({ count: await prisma.notificationOutbox.count({ where: { clearedAt: null, readAt: null } }) }));

  app.post('/notifications/read', async (request, reply) => {
    const b = z.object({ ids: idList }).safeParse(request.body);
    if (!b.success) return reply.code(400).send({ error: 'Dados inválidos' });
    await prisma.notificationOutbox.updateMany({ where: { id: { in: b.data.ids }, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  });

  // Limpa as escolhidas (ids nulo = todas) e devolve quais foram, para o "Desfazer"
  app.post('/notifications/clear', async (request, reply) => {
    const b = z.object({ ids: idList.nullable(), cleared: z.boolean() }).refine((x) => x.cleared || x.ids).safeParse(request.body);
    if (!b.success) return reply.code(400).send({ error: 'Dados inválidos' });
    const { ids, cleared } = b.data;
    const rows = await prisma.notificationOutbox.findMany({ where: { ...(ids ? { id: { in: ids } } : {}), clearedAt: cleared ? null : { not: null } }, select: { id: true } });
    const found = rows.map((r) => r.id);
    const now = new Date();
    await prisma.notificationOutbox.updateMany({ where: { id: { in: found } }, data: cleared ? { clearedAt: now, readAt: now } : { clearedAt: null } });
    return { ids: found };
  });

  app.get('/settings/notifications', async () => toDTO(await getSettings()));

  app.put('/settings/notifications', async (request, reply) => {
    const b = body.safeParse(request.body);
    if (!b.success) return reply.code(400).send({ error: 'Dados inválidos' });
    const { newTransactionMinCents, lowBalanceCents, quietStart, quietEnd, ...flags } = b.data;
    // Horário de silêncio só vale com início e fim
    const quiet = quietStart && quietEnd ? { quietStart, quietEnd } : { quietStart: null, quietEnd: null };
    const data = { ...flags, ...quiet, newTransactionMin: BigInt(newTransactionMinCents), lowBalanceCents: BigInt(lowBalanceCents) };
    const userId = currentUserId();
    const s = await prisma.notificationSettings.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return toDTO(s);
  });
}
