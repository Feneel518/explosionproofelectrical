const assert = require('node:assert/strict');
const { test, mock } = require('node:test');
const { load } = require('./test-loader.cjs');

const configure = () => Object.assign(process.env, { GMAIL_CLIENT_ID: 'fixture', GMAIL_CLIENT_SECRET: 'fixture', BETTER_AUTH_URL: 'http://localhost:3000', GMAIL_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') });

test('a Google access token is reused until it nears expiry, per mailbox grant, and dropped when rejected', async t => {
  const saved = { ...process.env };
  configure();
  t.after(() => { process.env = saved; mock.restoreAll(); });
  let issued = 0, status = 200;
  mock.method(globalThis, 'fetch', async url => String(url).includes('oauth2')
    ? Response.json({ access_token: `token-${++issued}`, expires_in: 3600 })
    : Response.json({ ok: true }, { status }));
  const google = load('src/lib/gmail/google');
  const get = key => google.cachedGmailToken(key, value => value);
  assert.deepEqual(await Promise.all([get('grant-a'), get('grant-a')]), ['token-1', 'token-1'], 'simultaneous reads share one exchange');
  assert.equal(await get('grant-b'), 'token-2', 'another grant never receives this token');
  const now = Date.now();
  const clock = mock.method(Date, 'now', () => now + 56 * 60_000);
  assert.equal(await get('grant-a'), 'token-3');
  clock.mock.restore();
  status = 401;
  await assert.rejects(google.gmailGet('token-3', 'messages/x'));
  assert.equal(await get('grant-a'), 'token-4', 'a rejected token is not reused');
});

test('a failed token exchange is not remembered', async t => {
  const saved = { ...process.env };
  configure();
  t.after(() => { process.env = saved; mock.restoreAll(); });
  let fail = true;
  mock.method(globalThis, 'fetch', async () => fail ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'ok', expires_in: 3600 }));
  const google = load('src/lib/gmail/google');
  await assert.rejects(google.cachedGmailToken('grant', value => value), /Reconnect/);
  fail = false;
  assert.equal(await google.cachedGmailToken('grant', value => value), 'ok');
});

const id = '11111111-1111-4111-8111-111111111111';
function conversations({ cache = null, readAt = null, contentIndexedAt = new Date(), live } = {}) {
  const calls = { gmail: 0, writes: [] };
  const notification = { id, userId: 'owner', connectionId: 'mailbox', connection: { email: 'me@x.in', connectedAt: new Date(0) }, messageId: 'm1', threadId: 't1', subject: 'RFQ', sender: 'a@b.in', receivedAt: new Date(), snippet: 's', bodyText: 'Imported text', hasAttachments: true, contentIndexedAt, readAt, starred: false, status: 'NEW', internalNote: null };
  const gmailConnection = { count: async () => 1 };
  const gmailConversationCache = { findUnique: async () => cache, upsert: async args => calls.writes.push(['cache', args.create.content]) };
  const GmailApiError = class extends Error { constructor(status) { super('x'); this.status = status; } };
  const actions = load('src/lib/actions/dashboard/gmail/messageActions', {
    '@/lib/check/requireAuth': { requireAuth: async () => ({ user: { id: 'owner' } }) },
    '@/lib/gmail/access': { gmailAccess: async () => ({ accessToken: 'token', email: 'me@x.in' }) },
    '@/lib/gmail/google': { GmailApiError },
    '@/lib/gmail/conversation': {
      importedMessage: row => ({ messageId: row.messageId, bodyText: row.bodyText, bodyHtml: '', bodyDocument: '', attachments: [] }),
      getGmailConversationContent: async () => { calls.gmail++; return live(calls.gmail, GmailApiError); },
    },
    '@/lib/prisma/db': { prisma: {
      gmailConnection, gmailConversationCache,
      gmailNotification: { findFirst: async ({ where }) => where.userId === 'owner' && where.id === id ? notification : null, updateMany: async args => calls.writes.push(['read', args.data]) },
      $transaction: async work => work({ gmailConnection, gmailConversationCache }),
    } },
  });
  return { actions, calls };
}
const content = { warning: null, omitted: 0, messages: [{ messageId: 'm1', bodyText: 'Live', bodyHtml: '<b>Live</b>', bodyDocument: '<html>Live</html>', snippet: 'Live', hasAttachments: false }] };

test('the saved copy opens without contacting Gmail or marking mail as read', async () => {
  const stored = conversations({ cache: { fetchedAt: new Date(1), content } });
  const saved = await stored.actions.getSavedGmailConversationAction(id);
  assert.equal(saved.partial, false);
  assert.equal(saved.messages[0].bodyDocument, '<html>Live</html>');
  assert.equal(saved.messages[0].bodyHtml, '', 'the duplicate HTML is not sent');
  assert.equal(stored.calls.gmail, 0);
  assert.deepEqual(stored.calls.writes, []);

  const imported = await conversations().actions.getSavedGmailConversationAction(id);
  assert.equal(imported.partial, true);
  assert.equal(imported.messages[0].bodyText, 'Imported text');
  assert.equal(await conversations({ contentIndexedAt: null }).actions.getSavedGmailConversationAction(id), null);
  await assert.rejects(conversations().actions.getSavedGmailConversationAction('22222222-2222-4222-8222-222222222222'), /not found/);
});

test('opening mail marks it read, stores the full copy and skips Gmail while that copy is fresh', async () => {
  const first = conversations({ live: () => content });
  const opened = await first.actions.getGmailConversationAction(id);
  assert.equal(opened.partial, false);
  assert.ok(first.calls.writes.find(([kind]) => kind === 'read')[1].readAt instanceof Date);
  assert.equal(first.calls.writes.find(([kind]) => kind === 'cache')[1].messages[0].bodyHtml, '<b>Live</b>', 'the stored copy stays complete');

  const fresh = conversations({ cache: { fetchedAt: new Date(), content }, readAt: new Date() });
  await fresh.actions.getGmailConversationAction(id);
  assert.equal(fresh.calls.gmail, 0);
  assert.deepEqual(fresh.calls.writes, []);
});

test('a revoked reused token is retried once; other failures are not', async () => {
  const retried = conversations({ live: (attempt, GmailApiError) => { if (attempt === 1) throw new GmailApiError(401); return content; } });
  assert.equal((await retried.actions.getGmailConversationAction(id)).messages[0].bodyText, 'Live');
  assert.equal(retried.calls.gmail, 2);
  const failed = conversations({ live: (_, GmailApiError) => { throw new GmailApiError(500); } });
  await assert.rejects(failed.actions.getGmailConversationAction(id));
  assert.equal(failed.calls.gmail, 1);
});

test('mail requests must come from this site', () => {
  const { isSameOrigin } = load('src/lib/security/sameOrigin');
  const check = headers => isSameOrigin(new Request('http://internal:3000/api/gmail/mail', { method: 'POST', headers }));
  assert.equal(check({ origin: 'https://www.example.com', 'x-forwarded-host': 'www.example.com' }), true);
  assert.equal(check({ origin: 'https://evil.example', 'x-forwarded-host': 'www.example.com' }), false);
  assert.equal(check({ 'x-forwarded-host': 'www.example.com' }), false);
  assert.equal(check({ origin: 'null', 'x-forwarded-host': 'www.example.com' }), false);
});

test('local changes reach every saved list and a mailbox change empties the cache', async t => {
  const { MailCache } = load('src/components/dashboard/gmail/mailClient');
  const cache = new MailCache();
  const page = { total: 1, messages: [{ id, read: false, starred: false }] };
  cache.setList('inbox', page); cache.setList('unread', page);
  cache.setConversation(id, { id, starred: false, status: 'NEW' });
  cache.patch([id], { starred: true });
  assert.equal(cache.lists.get('inbox').messages[0].starred && cache.lists.get('unread').messages[0].starred, true);
  assert.equal(cache.conversations.get(id).starred, true);

  let answer;
  mock.method(globalThis, 'fetch', () => new Promise(resolve => { answer = () => resolve(Response.json({ id: 'late' })); }));
  t.after(() => mock.restoreAll());
  const warming = cache.warm('late');
  cache.clear();
  answer(); await warming;
  assert.equal(cache.lists.size + cache.conversations.size, 0, 'a late answer for the old mailbox is dropped');
});
