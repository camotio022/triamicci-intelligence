# Auditoria visual · Escalas e Cobertura

## Referência visual observada no app oficial

A tela **Operação da cozinha** organiza a entrada com título simples, cards de ação brancos independentes, ícones lineares vinho e títulos fortes. O estado principal aparece em **Resumo operacional**, num único bloco, com texto explicando o que pede atenção. As listas abaixo têm um título por item e metadados em segundo plano.

A primeira versão compacta não foi aprovada visualmente: filtros com aparência de botões principais, contornos repetidos, estados empilhados e espaçamento curto demais. A PR ficou em rascunho. A revisão usa os próprios padrões de cards e resumo da Cozinha, não apenas suas cores. A compactação vem de agrupar controles e recolher detalhes, não de reduzir tudo.

## Decisão de layout

1. **Painel compacto com miniaturas e detalhe sob demanda (escolhido):** mantém período, versão, alertas e próxima ação à vista. No celular, dá contexto semanal sem exigir uma matriz horizontal; no desktop, permite comparar setores e turnos com pouco deslocamento.
2. **Calendário amplo com painel lateral:** dá mais peso ao mês inteiro. Bom para exploração, mas adiciona uma etapa para selecionar a data e, no celular, aumenta a competição por espaço com a equipe e o detalhe de execução.

O estilo parte da Cozinha do Triamicci: card branco com raio e espaçamento consistentes, ícone linear vinho `#a71916` para ações e seleção, superfícies neutras, títulos curtos e cores de estado acompanhadas de texto. Prioridade de leitura: **onde estou → o que precisa de atenção → como agir → qual é a evidência**. O redesenho não altera permissões, cálculo de taxas, horário, folga, ponto ou validação de jornada.

## Diagnóstico e mudança por superfície

| Superfície | Problema observado | Ajuste |
| --- | --- | --- |
| Cabeçalho de Escalas | Título, versão, seletor e geração apareciam em blocos separados. | Faixa única com escopo do rascunho e atalhos. |
| Quadro de folgas mensal e semanal | Equipe, mês, modos e cartões completos competiam pelo início da tela. | Navegação compacta, prévias semanais e foco operacional no dia. |
| Equipe, domingos e virada de mês | Lista extensa e regras especiais ficavam no mesmo nível de informação. | Busca acessível, sinalização de conflito e contexto do dia sem esconder o alvo de arrastar ou tocar. |
| Jornadas e horários | Dois painéis recolhíveis em sequência e formulário fragmentado. | Uma abertura, campos de identificação e horas agrupados, revisão e ação num único rodapé. |
| Coberturas previstas em Escalas e Impacto | Taxa, horários, estado e explicação brigavam entre si; muitos detalhes repetidos por ocorrência. | Linhas por data, ausência e substituto à frente, detalhes técnicos disponíveis sob demanda. |
| Quadro de Cobertura | Filtros distantes; colunas e cabeçalhos repetiam estado e quantidade. | Controles agrupados e linhas compactas, com prioridade para pendências e uma ação clara. |
| Calendário e financeiro da Cobertura | A projeção do mês disputava com a operação do dia e empurrava decisões. | Resumo dobrável, datas e cinco etapas financeiras com hierarquia própria. |
| Análise da ocorrência | Painéis repetidos e excesso de texto antes da decisão. | Cabeçalho com estado, horários e próximo passo, seguido de evidências e alternativas. |
| Profissionais externos | Ações de cadastro, habilidades e disponibilidade no mesmo nível de leitura. | Lista compacta e formulário agrupado por identificação, qualificação e disponibilidade. |
| Histórico e configurações | A etapa de consulta e a etapa de edição não se distinguiam visualmente. | Histórico orientado por mês e configuração agrupada por assunto. |
| Publicação e arquivo | Ações de publicação e retirada podiam competir com ações rotineiras. | Controle de publicação separado e histórico/lixeira recolhíveis; confirmações preservadas. |

## Verificações de aceitação

- Em celular, sem rolagem lateral no corpo da página; o toque nos dias e controles continua funcional. A rolagem dentro de uma faixa de miniaturas não deve impedir rolar a tela.
- No desktop, períodos e turnos podem ser comparados sem repetir o cabeçalho; existe um caminho óbvio para ações secundárias.
- Confirmar planejamento não autoriza execução. Bloqueios e estados de revisão continuam explícitos, inclusive na ocorrência Rodolfo/Suberlânio.
- Verificar calendário, lista, busca, abertura de detalhe, jornada, desfazer, rascunho, alternativa, foco após navegação e aba externa com dados fictícios.
- Conferir abas de configuração, financeiro e histórico e testar com teclado, toque e diferentes larguras.
