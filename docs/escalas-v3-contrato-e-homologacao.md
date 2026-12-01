# Escalas V3 — Contrato operacional e homologação

Referência: decisões discutidas em 30/11/2026 sobre a escala impressa 5×2 da unidade Barigui. Este documento registra requisitos, não certifica a execução integral. Nenhuma escala oficial deve ser alterada durante testes.

## Estado confirmado no GitHub

- [x] PR #246: bloqueios essenciais separados de déficits operacionais, retirada do Mural, revisão, arquivo/restauração e correção de contagem geral versus competência. Integrado em development; CI aprovado.
- [x] PR #247: miniatura semanal de sete dias, seleção individual, semana ativa no celular, todas as semanas no desktop, quadro de movimentação preservado. Integrado em development; CI aprovado.
- [x] PR #248: política versionada de domingo substitutivo, folga fixa individual, recalcular semanas nas sugestões, testes do motor. Integrado em development; CI aprovado.
- [x] Regressão em Chromium mobile e desktop e emulador Firebase com unidade e contas isoladas.
- [ ] Homologação funcional em dispositivos reais com ambiente de testes separado.
- [x] Virada de mês/ano com vizinho publicado: o rascunho herda o padrão compartilhado quando compatível. O servidor compara os dias oficiais e exige novo salvamento se a publicação vizinha mudou após a revisão.
- [x] Conciliar vizinhos com um único rascunho por período. A semana usa o par habitual do mês em que começa e o domingo do mês em que termina. Publicação vizinha tem prioridade. Com múltiplas versões provisórias, nenhuma é escolhida automaticamente.
- [ ] Conferir migração de rascunhos antigos, folga fixa ausente, colaboradores inativos e sincronização dos cálculos de todas as telas.

## Regras acordadas

1. Semana normal: cinco dias de trabalho e duas folgas, normalmente consecutivas.
2. Semana do domingo mensal: uma folga fixa individual mais o domingo, totalizando duas folgas. A folga fixa pode diferir do par habitual (exemplo: terça em vez de quarta e quinta).
3. Mover domingo restaura o par habitual na semana de origem e aplica a folga fixa na semana de destino. Recalcular cobertura e taxas em todos os dias afetados. Semana segunda a domingo é a convenção inicial; validar descanso entre semanas.
4. Ausências aprovadas prevalecem; não devem desaparecer em simulação. Não editar escala publicada diretamente; usar revisão.
5. Bloquear publicação por ausência de cozinheiro em turno operacional ou ausência de gestão responsável, além das validações estruturais obrigatórias. Déficits de quantidade e competência geram alertas e sugestões, não impedem por si sós.
6. Cobertura gerencial recíproca: gerente e subgerente assumem responsabilidade quando o outro folga; responsabilidade não equivale a presença em todos os horários.
7. Cobertura entre cozinheiros: considerar jornada planejada válida, não apenas o turno habitual. Não presumir autorização ou regularidade de dobra.
8. Turnos seg–sáb propostos conforme leitura da escala: manhã 08:00–17:24, intervalo 14:00–15:00; noite 12:56–22:20, intervalo 15:00–16:00. Confirmar domingos e horários especiais. Tornar configurável, sem alteração automática de dados reais.
9. Escalas especiais individuais e coletivas: Natal (24/25 dezembro, equipe da noite) e Ano Novo (31 dezembro/1 janeiro, equipe da manhã), conforme relato/interpretacão das fotos. Confirmar funcionamento efetivo da unidade e compensação das folgas. Não inferir fechamento ou jornada integral.
10. Separar turno habitual, jornada planejada por data e jornada realizada pelo ponto. Mural, Presença e Cobertura devem ler a mesma escala efetiva.
11. Preservar quadro de movimentação, sugestões, competências, feriados/picos, taxas, notificações, revisões e lixeira. Mobile-first: sete miniaturas sem rolagem horizontal, informações prioritárias compactas, detalhes sob demanda; desktop aproveita espaço disponível. Não sacrificar legibilidade nem acessibilidade.

## Trabalho restante

- [ ] Corrigir e testar fronteiras de mês/ano, folgas e histórico; sugestão e alteração manual devem respeitar semanas protegidas.
- [x] Folga da semana do domingo mensal configurável no Cadastro Mestre, visível em Minha Ficha e usada como padrão de novos quadros. Fichas antigas mantêm a folga cadastrada como padrão até a gestão editar o campo.
- [x] Configurar horários de referência por turno para seg–sáb e domingo, com aplicação explícita à jornada por data. Os horários propostos de seg–sáb estão disponíveis para preenchimento; domingo exige cadastro.
- [x] Configurar folgas individuais ou por turno em intervalos especiais. A configuração exige gestão e é auditada, e os lançamentos entram na revisão da escala.
- [x] Jornada por data com intervalo, turno efetivo e revisão explícita da gestão. O lançamento publicado alimenta quadro, Cobertura, Mural e Minha Jornada.
- [ ] Definir compensação de folgas especiais e validar automaticamente o descanso entre datas.
- [x] Configurar funcionamento especial por intervalo, incluindo viradas de mês e ano. O rascunho salva a configuração aplicada. Validação essencial e Cobertura consideram os turnos abertos da versão da escala.
- [ ] Integrar cobertura habitual dos cozinheiros e gestores, com validação de horários, descansos, conflitos e taxas.
- [ ] Atualizar Mural, Presença e Cobertura para consumir a mesma fonte efetiva.
- [ ] Revisar o quadro e miniaturas em viewport mobile e desktop reais, sem duplicação visual.
- [ ] Validar sincronização, retirada, revisão, notificações e restauração com dados de teste.
- [ ] Testes de regressão, aprovação CI, integração em development. Main somente com autorização específica.

## Critérios de aceite

| Cenário | Resultado esperado |
|---|---|
| Semana normal, par qua/qui | 5 trabalhos, 2 folgas |
| Domingo 06/12/2026 e fixa terça | Folgas 01/12 e 06/12, 5 trabalhos |
| Mover domingo para 13/12 | Origem volta a qua/qui; destino folga 08/12 e 13/12 |
| Domingo em semana que cruza mês | Mesmos lançamentos efetivos nos dois meses; publicação não altera histórico vizinho |
| Ausência aprovada | Mantida na prévia, gravação e cobertura |
| Cozinheiro habitual ausente, cobertura planejada válida | Reconhece cobertura sem falso bloqueio |
| Turno operacional sem cozinheiro | Bloqueia publicação |
| Gestão ausente | Bloqueia publicação |
| Equipe reduzida com funções essenciais | Alerta e sugere reforço |
| Natal/Ano Novo | Exceção coletiva com datas efetivas e funcionamento configurado |
| Mobile | Sete dias legíveis em uma linha; quadro original preservado; sem overflow horizontal |
| Desktop | Semanas completas e detalhes acessíveis |
| Escala publicada | Retirada auditada; revisão não altera versão original; arquivo protegido |

As fotografias são referência de homologação, não autorização para copiar dados pessoais ou publicar escalas. Confirmar horários e regras de descanso aplicáveis antes do aceite operacional.
