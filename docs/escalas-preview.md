## Preview da Escalas V3

A PR usa o ambiente Preview da Vercel. Configure as variáveis com escopo na branch de teste. Use o alias HTTPS da branch como PUBLIC_APP_URL e abra o aplicativo por esse mesmo endereço. O backend confere a origem das requisições.

- APP_ENV e VITE_APP_ENV devem ter o valor staging.
- FIREBASE_EXPECTED_PROJECT_ID e VITE_FIREBASE_PROJECT_ID devem ser o ID do mesmo projeto Firebase de homologação.
- VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID e VITE_FIREBASE_AUTH_DOMAIN vêm do aplicativo Web registrado nesse projeto.
- FIREBASE_SERVICE_ACCOUNT_JSON é um segredo de servidor do projeto de homologação. Cadastre na Vercel, fora do repositório.
- Para testar módulos de arquivos e notificações, preencha também VITE_FIREBASE_STORAGE_BUCKET e VITE_FIREBASE_MESSAGING_SENDER_ID do app de homologação.

Ative os provedores de login usados pela equipe no Firebase de homologação, autorize o domínio do Preview no Authentication e use uma conta de teste com vínculo ativo em uma unidade fictícia. Aplique as regras e os índices do repositório somente ao projeto de homologação. Após alterar variáveis, refaça o deploy. O build valida a configuração antes de publicar a interface.
