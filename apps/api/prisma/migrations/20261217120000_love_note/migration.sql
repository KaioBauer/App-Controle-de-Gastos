-- Recado de carinho: fica esperando até quem recebeu confirmar no app
CREATE TABLE "LoveNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "LoveNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LoveNote_userId_confirmedAt_idx" ON "LoveNote"("userId", "confirmedAt");

ALTER TABLE "LoveNote" ADD CONSTRAINT "LoveNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoveNote" ADD CONSTRAINT "LoveNote_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
