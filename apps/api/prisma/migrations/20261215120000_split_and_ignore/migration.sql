-- Ignorar: fora de gastos, entradas, análises e orçamentos
ALTER TABLE "Transaction" ADD COLUMN "ignored" BOOLEAN NOT NULL DEFAULT false;

-- Dividir: parte do valor conta em uma segunda categoria
ALTER TABLE "Transaction" ADD COLUMN "splitCategoryId" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "splitCents" BIGINT;

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_splitCategoryId_fkey" FOREIGN KEY ("splitCategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
