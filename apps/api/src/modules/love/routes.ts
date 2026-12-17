import type { LoveNoteDTO } from '@financas/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Env } from '../../env';
import { prisma, runAsUser } from '../../lib/db';
import { requireAuth } from '../../plugins/session';
import { unreviewedCount } from '../finance/queries';
import { createWebPushSender, sendToAll } from '../push/service';
import { prismaSubscriptionStore } from '../push/store';

const hour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Recado de carinho (criado por `send-push --amor <quem mandou>`): aparece ao abrir o app até ser
 * confirmado, e a confirmação avisa na hora quem mandou.
 */
export async function loveRoutes(app: FastifyInstance, { env }: { env: Env }) {
  app.addHook('preHandler', requireAuth);
  const sender = createWebPushSender(env);

  // Só o mais recente: dois dias sem abrir o app não viram quatro telas seguidas
  app.get('/love', async (): Promise<{ note: LoveNoteDTO | null }> => {
    const n = await prisma.loveNote.findFirst({ where: { confirmedAt: null }, orderBy: { createdAt: 'desc' } });
    return { note: n && { id: n.id, title: n.title, body: n.body } };
  });

  app.post('/love/:id/confirm', async (request, reply) => {
    const { id } = z.object({ id: z.string().max(64) }).parse(request.params);
    const note = await prisma.loveNote.findFirst({ where: { id }, include: { user: { select: { username: true } } } });
    if (!note) return reply.code(404).send({ error: 'Não encontrado' });
    const now = new Date();
    // Os mais antigos que ficaram sem resposta são confirmados junto. Outro aparelho já confirmou: não avisa de novo
    const { count } = await prisma.loveNote.updateMany({ where: { confirmedAt: null, createdAt: { lte: note.createdAt } }, data: { confirmedAt: now } });
    if (count > 0) {
      const title = `${cap(note.user.username)} também te ama ❤️`;
      const body = `Confirmou às ${hour.format(now)}, respondendo ao seu "${note.title}".`;
      await runAsUser(note.fromUserId, async () => {
        // Direto, sem passar pelo horário de silêncio; fica na lista de notificações já como enviada
        await prisma.notificationOutbox.create({
          data: { userId: note.fromUserId, dedupeKey: `love:${note.id}`, type: 'love', title, body, url: '/notificacoes', sentAt: now },
        });
        await sendToAll({ title, body, url: '/notificacoes', tag: `love:${note.id}`, badge: await unreviewedCount() }, prismaSubscriptionStore, sender);
      }).catch((err) => request.log.error({ err }, 'Aviso de recado confirmado falhou'));
    }
    return { ok: true };
  });
}
