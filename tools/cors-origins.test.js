// Which browser pages may read the API's answers (worker/src/auth.ts corsHeadersFor). Production allows ONE page, the production web app. The staging web view (the-office-staging-preview.pages.dev) is allowed
// only on a rehearsal deployment (ENGINE_REHEARSAL = "1"), never on production, and no other origin is ever allowed.
const kit = require('./engine-kit.js');

module.exports = kit.guard('cors origins', async ({ check }) => {
  const { corsHeadersFor } = kit.bundle('auth.ts', 'cors-origins-suite');
  const asked = (origin, env) => corsHeadersFor(new Request('https://api.example/auth/me', { headers: origin ? { Origin: origin } : {} }), env)['Access-Control-Allow-Origin'];
  const PROD = 'https://the-office-preview.pages.dev', STAGING = 'https://the-office-staging-preview.pages.dev';
  check(asked(PROD) === PROD && asked(PROD, {}) === PROD && asked(PROD, { ENGINE_REHEARSAL: '1' }) === PROD, 'the production web app may always read the answers');
  check(asked(STAGING, { ENGINE_REHEARSAL: '1' }) === STAGING, 'the staging web view may read the answers on a rehearsal (staging) deployment');
  check(asked(STAGING) === undefined && asked(STAGING, {}) === undefined && asked(STAGING, { ENGINE_REHEARSAL: '' }) === undefined && asked(STAGING, { ENGINE_REHEARSAL: '0' }) === undefined, 'on production (no rehearsal setting) the staging web view is NOT allowed');
  const EMPTY = 'https://the-office-staging-empty.pages.dev';
  check(asked(EMPTY, { ENGINE_REHEARSAL: '1' }) === EMPTY && asked(EMPTY) === undefined && asked(EMPTY, { ENGINE_REHEARSAL: '0' }) === undefined, 'the empty-business staging view may read the answers on staging only, never on production');
  for (const other of ['https://evil.example', 'https://the-office-staging-preview.pages.dev.evil.example', 'http://the-office-staging-preview.pages.dev', 'https://x-the-office-staging-preview.pages.dev']) {
    check(asked(other, { ENGINE_REHEARSAL: '1' }) === undefined && asked(other) === undefined, `no other origin is allowed, even on staging (${other})`);
  }
  check(asked(null, { ENGINE_REHEARSAL: '1' }) === undefined, 'a request with no Origin gets no allow header (the native app and curl do not need one)');
});
if (require.main === module) kit.standalone(module.exports);
