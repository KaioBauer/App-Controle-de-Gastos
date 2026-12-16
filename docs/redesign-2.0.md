# Kaixa 2.0: regras do visual

Fonte: canvas "Kaixa · Redesign 2.0" no Claude Design. Este resumo vale para qualquer tela nova.

1. **Lime (`--acc`) só no botão + e na ação principal da tela** (e no cursor do campo de valor). Selos de período e status são neutros.
2. **Verde = bom para você, vermelho ou âmbar = ruim.** Gasto que caiu é verde. Sempre com seta ou texto, nunca só cor.
3. **Cada categoria tem cor e ícone fixos** em gráfico, chip, quadradinho e conta (`lib/category-color.ts`, classe `cat`).
4. **Escala enxuta:** texto 12, 13, 15, 18, 24, 44; raios 10, 20, 999; espaços múltiplos de 4.
5. **Listas legíveis:** nome limpo do estabelecimento (`lib/names.ts`); o texto do banco só aparece no detalhe.
6. **Ajustes para pessoas:** credenciais e comandos ficam fora do caminho principal.

Escuro é o padrão dos tokens; o claro vem do sistema ou da escolha em Ajustes (`lib/theme.ts`).
Navegação: Início, Cartões, Análise, Extrato e o botão +. Orçamentos abre por Análise; Ajustes, pelo avatar.

## Fases

- [x] 1. Base visual, navegação e telas existentes
- [x] 2. Gestos: revisar em pilha, deslizar a linha, deslizar para confirmar, pilha de cartões, trocar de mês no saldo, desfazer
- [x] 3. Novas: previsão, calendário, assinaturas, revisão em lote, lançar por texto, orçamentos sugeridos, resumo da semana, Pergunte ao Kaixa
- [ ] 4. Só com app nativo (Capacitor/Expo): vibração no iPhone, widgets, ações na notificação

## Gestos

Todo gesto tem um caminho por toque, e as animações somem com "reduzir movimento" ligado.

- Linha do extrato (`ui/SwipeRow.tsx`): as mesmas ações existem no detalhe da transação.
- Deslizar para confirmar (`ui/SlideConfirm.tsx`): pagar conta e lançamentos acima de R$ 1.000; dois toques também confirmam.
- Botão +: tocar abre o leque; segurar e arrastar escolhe direto.
- Saldo: segurar e arrastar (ou tocar no nome do mês) mostra o saldo de cada dia, 90 para trás e 30 para a frente. O futuro desconta só contas e faturas previstas.
- Cartão: arrastar para o lado (ou o botão) vira e mostra o melhor dia de compra.
- Análise: pinça no gráfico muda entre ano, mês e semana; a rosca gira ou responde ao toque na fatia.
- Meta: arrastar a moeda até o anel guarda o valor, como o botão Guardar.
- Segurar uma transação abre a prévia; tocar abre o detalhe.
- Notificações (sino do Início): lista o que já foi avisado; remover uma, ou limpar tudo, só esconde (o registro evita aviso repetido).
- Deslizar para confirmar: valores altos e conta paga (lima); apagar lançamento, excluir conta, meta ou categoria e remover conexão (vermelho); revisar todas e retirar da meta.
- "Pergunte ao Kaixa" responde por regras no servidor (`apps/api/src/domain/ask.ts`): nenhum dado sai do app.
