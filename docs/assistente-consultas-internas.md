# Assistente: consultas internas e cards verificáveis

## Contrato
- A conversa de consultas não chama um provedor externo. Não envia perguntas livres, fotos, histórico nem registros operacionais. O histórico privado é recuperado pelo servidor a partir da conta e unidade autenticadas; o cliente não fornece contexto anterior.
- O adaptador classifica perguntas de estoque, escala publicada, presença e produção do dia. Perguntas conceituais conhecidas têm resposta local; intenções ambíguas pedem esclarecimento. Consultas não alteram dados operacionais.
- Para cada resultado a API envia texto e, quando há dados verificáveis, um card tipado. O frontend não calcula saldos nem transforma falta de informação em zero.
- Estoque usa a unidade canônica, o catálogo ativo e o saldo por área, distinguindo saldo calculado por movimentos, contagem parcial e dado não confirmado.
- Escala lê somente publicação oficial pela data consultada. Nomes aparecem no card apenas se solicitados expressamente por um perfil de gestão e nunca são copiados para o histórico do card. Presença fornece totais gerenciais e separa registros reais de previsão.
- O rollout gerencial existente continua valendo. Sem o flag, o operador autorizado pode consultar estoque, produção e totais da escala, mas não recebe dados de ponto da equipe nem nomes no card.
- O Assistente deixa de oferecer resposta aberta e análise de anexos por provedor nesta etapa. Rascunhos privados já existentes continuam acessíveis quando habilitados. O OCR dedicado de Produção continua separado e não foi alterado.

## Validação e liberação
- Verificar localmente `npm run test:rules`, `npm run build`, `tests/ai-result-mobile.test.mjs` e `tests/ai-local-api-emulator.test.mjs` em Firebase fictício.
- Em ambiente publicado de homologação, repetir arroz por área, domingo publicado, presença sem nomes e fila de produção. Conferir com gestão e operação pelo menos uma vez, incluindo as restrições por papel.
- Não usar dados pessoais reais com serviços externos como alternativa quando uma consulta local estiver indisponível.
