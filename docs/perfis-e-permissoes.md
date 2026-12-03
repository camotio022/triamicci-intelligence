# Perfis e permissões
Caminho: Administração → Gestão de pessoas → Acessos → Perfis e permissões. Gerente e subgerente consultam; somente administrador em sessão pessoal pode publicar alterações e restaurações na sua unidade.

A unidade começa sem configuração personalizada. Os acessos existentes continuam em vigor. Edição permite bloquear ou devolver o acesso originalmente permitido aos perfis não administradores, sem promover a conta nem remover restrições já exigidas pela operação (vínculo, etapa, titularidade, validação de dados ou regras de aprovação). A célula “Fluxo com revisão” descreve um fluxo existente, não uma nova forma de delegar aprovação. Permissões não mapeadas permanecem no fluxo anterior e não aparecem como editáveis.

| Ação editável | Operações estáveis |
| --- | --- |
| Avisar falta ou disponibilidade | v3Signal e availabilityCheck |
| Conferir armazenamento | storageCount (storageReview não é alterado) |
| Registrar contagem oficial | v3Count e count (aprovar fechamento é uma regra separada) |
| Registrar produção | finish, finishPortioning, storagePrepare e v3Produce (planejar e configurar são independentes) |
| Solicitar troca ou cobertura | requestChange (responder convites e aprovar são independentes) |

As restrições editáveis são verificadas pelo backend dentro das mesmas transações que registram as operações. Alterações e restaurações exigem confirmação da revisão atual, geram um registro auditável e não reescrevem dados anteriores. A revisão zero é o padrão. O quadro não administra administradores, convites, terminais ou papéis. A decisão efetiva acompanha o vínculo vigente, e não a unidade ou o papel enviado pelo cliente.
