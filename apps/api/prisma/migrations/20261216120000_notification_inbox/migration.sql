-- Tela de notificações: lida e limpa. Limpar só esconde: a linha fica, porque a dedupeKey
-- é o que impede o mesmo aviso de ser gerado outra vez.
ALTER TABLE "NotificationOutbox" ADD COLUMN "readAt" TIMESTAMP(3);
ALTER TABLE "NotificationOutbox" ADD COLUMN "clearedAt" TIMESTAMP(3);

-- O que já existia não conta como novo
UPDATE "NotificationOutbox" SET "readAt" = CURRENT_TIMESTAMP;

CREATE INDEX "NotificationOutbox_userId_createdAt_idx" ON "NotificationOutbox"("userId", "createdAt");
