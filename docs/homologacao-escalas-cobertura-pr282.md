# Homologação de Escalas e Cobertura Inteligente · PR 282

Ambiente: Node 24, Firebase Auth/Firestore Emulator com projeto demo, Playwright e dados fictícios. O rascunho de dezembro em produção não foi consultado nem alterado. A aprovação desta PR deve depender do CI e da revisão dos pontos sem evidência abaixo.

| Critério | Implementação e evidência | Limite da evidência |
| --- | --- | --- |
| 1. Identidade por ocorrência | `coverage-contract.js`: data e ausência dentro da escala; teste de migração da chave legada e deduplicação ao substituir. Propostas e Mural usam a mesma identidade quando vinculados à ausência. | Reforços genéricos sem ausência identificada continuam sendo ocorrências de proposta, não coberturas fixas. |
| 2. Indicação automática | `fixed-responsibility.js`, `recurring-impact.js`; testes de cozinha e substituição automática entre gestão. | Uma indicação não comprova presença. |
| 3. Jornada habitual preservada | `coverage-contract.test.mjs` e emulador recorrente: confirmar planejamento não altera lançamentos, não cria convite e não registra pagamento. | Remanejamento e aprovação de jornada exigem ações separadas. |
| 4. Decisões por indicação | `RecurringCoveragePlanning.jsx`, `coverage-contract.js`, gravação no rascunho com revisão esperada e histórico da decisão. | O histórico é gravado na trilha de auditoria; não há tela nova para consultar toda a trilha. |
| 5. Alternativas | Alternativas por cargo/setor, certificações, jornada da data, disponibilidade, prioridade, taxa e motivo; externos em lista separada, só para turnos completos. | A indicação de planejamento pode continuar pendente de execução quando a jornada não encaixa. |
| 6. Gestão | Responsabilidade automática e necessidade de presença por turno separadas; regressão em `operational-coverage.test.mjs` para a proposta indevida ao subgerente. | Não aplica automaticamente horas adicionais. |
| 7. Gerador considera cobertura fixa | `generate-month.js` reutiliza previsão recorrente e avaliação operacional por dia; testes de folgas travadas, custos, horários e responsabilidades. | A busca é heurística e não promete ótimo matemático. |
| 8. Habilidades e simultaneidade | Avaliação de intervalos e estações simultâneas, incluindo feriado e pico; testes do gerador e da cobertura. | Certificação ausente não conta como qualificação. |
| 9. Prioridade interna/externa | `external-assignment.js`, seletor de externos no quadro, emulador do ciclo de convocação e testes da prioridade interna. | Sem integração de envio a externos: a gerência registra a convocação e documenta o aceite obtido fora do app. |
| 10. Fontes de horários | Horário operacional explícito para externo; padrão individual/dia planejado para empregado; não presume disponibilidade antiga vazia. | Cadastros antigos sem fonte verificável seguem para revisão pela unidade. Não há migração automática de dados reais. |
| 11. Financeiro por etapa | Resumo por ocorrência sem duplicar previsão; histórico mensal e registro de realização/pagamento. Testes do contrato e emulador de externos. | Registro de pagamento no sistema não dispara pagamento bancário. |
| 12. Recalcular após mudanças | Rascunho reconcilia após folgas, horários e regras; o gerador e a avaliação recalculam os dias afetados. | Não reautoriza proposta de execução automaticamente depois que a revisão muda. |
| 13. Revisão com histórico | `saveDraft` exige revisão esperada, revalida decisões e grava a mudança e a revisão anterior na mesma transação. Teste unitário distingue invalidação de reabertura. | A trilha guarda os estados e identificadores; plano revisado não sobrescreve pagamentos históricos. |
| 14. Projeções e notificações | Mural e Minha Ficha usam a publicação, histórico usa propostas reais, sinais atualizam cobertura e escala. Emulador garante que projeção não vaza taxa nem comprovação de aceite. | A entrega de push em um dispositivo real e a atualização de uma PWA instalada ainda precisam de verificação no ambiente da unidade. |
| 15. Planejar, executar e pagar | Testes de contrato e emulador validam as transições e a exigência de aceite e revisão independente; planejamento e cobertura aprovada não registram ponto. | Validação operacional no ambiente real é uma etapa separada. |

## Roteiro para revisão sem dados reais

1. No emulador ou em um preview isolado, abrir um rascunho fictício com um cozinheiro de manhã e outro ausente à noite. Confirmar o planejamento sem mudar a jornada. Trocar o substituto, recarregar e conferir a mesma ocorrência.
2. Mudar a disponibilidade ou a folga da alternativa e salvar uma revisão. Conferir a invalidação e o registro da revisão anterior.
3. Deixar a necessidade sem alternativa interna integral; cadastrar um externo com disponibilidade, abrir o turno e registrar a convocação. A conta que registrou não pode aprová-la; usar uma segunda conta e exigir comprovação de aceite.
4. Conferir no Mural apenas o nome, o turno e o estado operacional. Conferir na visão de gerência a taxa em uma única etapa de cada vez. Em uma data de teste já encerrada, registrar realização e depois pagamento.
5. No aparelho da unidade, após CI e preview aprovados, verificar PWA e notificações sem criar convocações, presença ou pagamentos fictícios em produção. Conferir a abertura do rascunho real de dezembro sem salvar alterações.
