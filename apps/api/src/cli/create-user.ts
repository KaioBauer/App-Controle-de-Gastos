import { createInterface } from 'node:readline/promises';
import argon2 from 'argon2';
import { asSystem, prisma, runAsUser } from '../lib/db';
import { ensureDefaults } from '../modules/finance/defaults';

/**
 * Cria um usuário (com dados próprios e separados dos outros) ou redefine a senha de um existente.
 * Uso: pnpm create-user                                   (pergunta no terminal)
 *      deploy/create-user.ps1 | deploy/create-user.sh     (do PC: pergunta aí e envia por SSH)
 *      printf 'usuario\nsenha\n' | node dist/cli/create-user.js   (usuário e senha pela entrada)
 */
async function readCredentials(): Promise<[string, string]> {
  if (process.env.USERNAME_NEW && process.env.PASSWORD_NEW) return [process.env.USERNAME_NEW.trim(), process.env.PASSWORD_NEW];
  // Sem terminal (SSH sem -t, pipe): lê as duas linhas de uma vez; perguntar linha a linha perdia a 2ª
  if (!process.stdin.isTTY) {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const [user = '', pass = ''] = raw.split(/\r?\n/);
    return [user.trim(), pass];
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const user = (await rl.question('Usuário: ')).trim();
  const pass = await rl.question('Senha (mín. 8 caracteres): ');
  rl.close();
  return [user, pass];
}

const [username, password] = await readCredentials();

if (!username || password.length < 8) {
  console.error('Usuário obrigatório e senha com pelo menos 8 caracteres.');
  process.exit(1);
}

const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
await asSystem(async () => {
  const existing = await prisma.user.findUnique({ where: { username } });
  const user = await prisma.user.upsert({ where: { username }, create: { username, passwordHash }, update: { passwordHash } });
  // Redefinir a senha encerra as sessões abertas
  if (existing) await prisma.session.deleteMany({ where: { userId: existing.id } });
  // Categorias padrão e a conta "Dinheiro" do usuário
  await runAsUser(user.id, () => ensureDefaults());
  console.log(existing ? `Senha de "${username}" redefinida.` : `Usuário "${username}" criado, com os próprios dados.`);
});
await prisma.$disconnect();
