// Executado pelo Vite no servidor de build. Nunca exporta credenciais para o bundle.
export function validateSchedulePreview(env) {
  if (env.VERCEL_ENV !== 'preview') return;
  const scheduleBranch = ['development', 'preview/escalas-v3'].includes(env.VERCEL_GIT_COMMIT_REF);
  if (!scheduleBranch && env.APP_ENV !== 'staging') return;

  const required = ['PUBLIC_APP_URL', 'FIREBASE_EXPECTED_PROJECT_ID', 'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_AUTH_DOMAIN',
    'FIREBASE_SERVICE_ACCOUNT_JSON'];
  const missing = required.filter(key => !env[key]?.trim());
  if (missing.length) throw new Error('Preview sem configuração de homologação: ' + missing.join(', '));
  if (env.APP_ENV !== 'staging' || env.VITE_APP_ENV !== 'staging')
    throw new Error('APP_ENV e VITE_APP_ENV devem ser staging.');

  const expected = env.FIREBASE_EXPECTED_PROJECT_ID;
  if (expected === 'triamicci-intelligence' || expected.startsWith('demo-') ||
      expected !== env.VITE_FIREBASE_PROJECT_ID)
    throw new Error('O frontend e a API precisam do mesmo projeto Firebase de homologação.');
  let service;
  try { service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON); }
  catch { throw new Error('JSON da conta de serviço inválido.'); }
  if (service?.project_id !== expected || !service.client_email || !service.private_key)
    throw new Error('A conta de serviço deve pertencer ao Firebase de homologação.');
  if (env.VITE_FIREBASE_AUTH_DOMAIN === 'triamicci-intelligence.firebaseapp.com')
    throw new Error('O domínio de autenticação pertence à produção.');
  if (![env.VERCEL_BRANCH_URL, env.VERCEL_URL].filter(Boolean).some(host => env.PUBLIC_APP_URL === 'https://' + host))
    throw new Error('PUBLIC_APP_URL deve corresponder à origem HTTPS deste Preview.');
}
