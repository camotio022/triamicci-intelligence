# Primeiro lote: Inventário, alertas e escala no Mural

## Escopo

- **Produtos contados hoje:** o intervalo do dia operacional (São Paulo) passou para a consulta Firestore. Cursor por horário + ID, com busca de um registro a mais para saber se há próxima página. A apuração, resultados e permissões não mudam. Um cursor de edição/dia antigo reinicia a consulta em vez de pular páginas. Cota esgotada deve aparecer como indisponibilidade, não como lista vazia.
- **Alertas de estoque e entregas:** a consulta não traz normalmente registros encerrados. Contagens agregadas na mesma leitura verificam se documentos legados com status ausente/nulo poderiam desaparecer. Se necessário, o caminho anterior e limitado permanece para a coleção incompatível. O limite considera alertas ativos quando o caminho indexado está completo. Push, caixa de entrada, aprovações e gravações não foram alterados.
- **Mural:** abre a publicação vigente e só enriquece a cobertura daquela edição. O seletor consulta metadados ao abrir Escala mensal, e cada edição carrega seus próprios dados ao ser escolhida. O fluxo gerencial de rascunhos e retirada de publicação permanece. O endpoint de lista sem escopo usado pelo planejador preserva o contrato anterior.

As consultas novas usam campos individuais com índices automáticos: at (com ID ASC na mesma direção), status (alertas) e period (publicação legada). Não há novo índice manual nem migração prevista nesta rodada. O emulador verifica resultados, não valida a configuração dos índices no projeto publicado; conferir ausência de isenções e erros de índice no ambiente aprovado antes de liberar.

## Evidência em dados fictícios

| Caminho isolado | Antes | Depois | O que foi comparado |
| --- | ---: | ---: | --- |
| Inventário, 200 saldos antigos e nenhum do dia | 200 | 1 | Cada consulta vazia tem pelo menos uma leitura estimada. |
| Inventário, primeira página entre 18 contagens com mesmo horário | 194 | 13 | Mesmos 12 resultados, outros 6 na próxima página sem perder o cursor. |
| Alertas, sete ativos entre 180 registros | 180 | 11 | Sete documentos + quatro contagens pequenas estimadas; mesmos IDs visíveis. |
| Mural, mês atual em banco com 12 publicações | 145 | 14 | Inclui o mínimo ao diretório e o ponteiro oficial no novo caminho; mesmas coberturas/alertas do mês. |

Estimativas locais das consultas comparadas; não incluem cobrança de entradas de índice, dependências de regras, autenticação do endpoint, retransmissão ou frequência real por expediente. O cenário de alerta com registros legados sem status pode economizar menos. Abrir histórico no Mural ainda consome a consulta daquele conteúdo, intencionalmente. Esses números não validam a meta global de 80% por dia.

## Verificações

- npm run test:rules
- npm run test:browser
- npm run test:emulator
- node scripts/audit-read-cost.mjs
- node --experimental-test-module-mocks scripts/measure-firestore-reads.mjs --session

Executar a leitura em um ambiente de homologação isolado com uma conta auxiliar e outra gerencial. Validar contagem conciliada mesmo com paginação, alerta ativo e entregue, mês atual e passado, mudança de edição, cobertura confirmada e retirada. Só medir produção no uso normal autorizado, nunca com testes de carga no Firebase oficial.

## Complemento: revisitas sem mudanças

- **Inventário:** reutiliza apenas a primeira página completa, do dia operacional atual, quando a sessão tem sinal ao vivo confirmado. Páginas seguintes continuam no servidor; cursor vencido força uma primeira página nova. Planejamento isolado não relê o inventário; movimentações de produção sinalizam estoque. Contagem, catálogo, reconexão e a virada do dia ainda atualizam a tela.
- **Mural:** a consulta da edição vigente é reutilizada por até cinco minutos na mesma sessão e no mesmo dia, desde que a conexão esteja confirmada. Mudanças de equipe, edição ou cobertura invalidam a resposta. Atualização manual continua indo ao servidor. Histórico, seleção explícita e rascunhos mantêm a política anterior.
- A configuração de push é somente leitura e não limpa mais o cache ao abrir Notificações. Inscrição, remoção e teste de push não mudaram.
- Na simulação mobile isolada, revisitar as duas telas em dois minutos disparou **zero novas consultas-alvo**, contra uma em cada tela antes. As alterações de estoque e cobertura continuaram trazendo resultados novos. Isso não estima leituras faturadas por turno.
