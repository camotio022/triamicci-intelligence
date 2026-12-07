# Piloto de consulta de turno pelo WhatsApp

Este protótipo roda só em teste. Não registra rota na Vercel, não lê Firestore remoto e não envia mensagens. A frase “Qual é meu turno amanhã?” consulta apenas a escala publicada da própria conta, usando o calendário de Curitiba. Entradas e dependências são fictícias.

Teste local: `node --test tests/whatsapp-shift-pilot.test.mjs`.

## Antes de testar com a Meta

- Usar número de teste, destinatário autorizado e nenhum dado real no primeiro teste.
- Validar a assinatura da notificação e o identificador do número empresarial antes de confiar no remetente.
- Vincular o número à conta por um fluxo autenticado e revogável. Revalidar a conta e a unidade no servidor em toda consulta.
- Limitar frequência e deduplicar a mensagem pelo ID do provedor. Não registrar texto, telefone ou horário pessoal em logs.
- Responder somente a consultas iniciadas pelo usuário dentro da janela de atendimento. Nada de envio proativo, alteração de escala ou LLM neste piloto.
