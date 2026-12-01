import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateSchedulePreview} from '../scripts/validate-schedule-preview.mjs';

const preview = {VERCEL_ENV:'preview', VERCEL_GIT_COMMIT_REF:'development', APP_ENV:'staging',
  VITE_APP_ENV:'staging', VERCEL_BRANCH_URL:'preview.example', PUBLIC_APP_URL:'https://preview.example',
  FIREBASE_EXPECTED_PROJECT_ID:'test-isolated', VITE_FIREBASE_PROJECT_ID:'test-isolated',
  VITE_FIREBASE_API_KEY:'test', VITE_FIREBASE_APP_ID:'test', VITE_FIREBASE_AUTH_DOMAIN:'test-isolated.firebaseapp.com',
  FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'test-isolated',client_email:'fixture',private_key:'fixture'})};
test('aceita configuração isolada e preserva build local e produção', () => {
  for (const env of [preview, {}, {VERCEL_ENV:'production'}]) assert.doesNotThrow(() => validateSchedulePreview(env));
});
test('rejeita omissão, origem incorreta, produção e credencial divergente', () => {
  for (const change of [{VITE_APP_ENV:''}, {APP_ENV:''}, {VITE_FIREBASE_API_KEY:''}, {PUBLIC_APP_URL:'https://official.example'},
    {FIREBASE_EXPECTED_PROJECT_ID:'triamicci-intelligence'}, {FIREBASE_SERVICE_ACCOUNT_JSON:'{}'},
    {FIREBASE_SERVICE_ACCOUNT_JSON:'invalid'}, {VITE_FIREBASE_PROJECT_ID:'other'}])
    assert.throws(() => validateSchedulePreview({...preview,...change}));
});
