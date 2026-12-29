const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./test-loader.cjs');

const infoId = '11111111-1111-4111-8111-111111111111', salesId = '22222222-2222-4222-8222-222222222222', mailId = '33333333-3333-4333-8333-333333333333';
const scopes = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send';
const mailbox = (id, email, extra = {}) => ({ id, userId: 'owner', email, grantedScopes: scopes, searchQuery: 'in:inbox', connectedAt: new Date(0), lastSyncedAt: null, lastSyncAttemptAt: null, lastSyncError: null, autoPrepareDrafts: null, encryptedRefreshToken: 'x', ...extra });
const boxes = () => [mailbox(infoId, 'info@us.test'), mailbox(salesId, 'sales@us.test')];
const matches = (row, where) => Object.entries(where).every(([key, rule]) => rule && typeof rule === 'object' && 'equals' in rule ? row[key].toLowerCase() === rule.equals.toLowerCase() : rule && typeof rule === 'object' && 'in' in rule ? rule.in.includes(row[key]) : row[key] === rule);
const { GmailApiError } = load('src/lib/gmail/google');

function inbox(rows, sync) {
  const updates = [];
  const actions = load('src/lib/actions/dashboard/gmail/inboxActions', {
    '@/lib/check/permissions': { requirePermission: async () => ({ user: { id: 'owner' } }) },
    '@/lib/gmail/google': { gmailIsConfigured: () => true, gmailCanSend: () => true, DEFAULT_GMAIL_QUERY: 'q', GmailApiError },
    '@/lib/gmail/sync': { syncGmail: sync }, '@/lib/gmail/prepareDraft': { prepareRecentDrafts: async () => 0 }, 'next/server': { after: () => {} },
    '@/lib/prisma/db': { prisma: {
      gmailConnection: { findMany: async ({ where }) => rows.filter(row => matches(row, where)), updateMany: async args => updates.push(['update', args]), deleteMany: async args => updates.push(['delete', args]) },
      gmailThreadLink: { findMany: async () => [] }, gmailDraftPreparation: { findMany: async () => [] },
      gmailNotification: { count: async () => 0, findMany: async () => [], groupBy: async ({ where }) => where.category === 'PURCHASE_ORDER' ? [{ connectionId: salesId, _count: { _all: 2 } }] : where.category ? [] : [{ connectionId: infoId, _count: { _all: 3 } }, { connectionId: salesId, _count: { _all: 4 } }] },
    } },
  });
  return { actions, updates };
}

test('every mailbox is checked, and one with expired access neither stops nor hides the others', async () => {
  const checked = [];
  const { actions } = inbox([...boxes(), mailbox('other', 'else@them.test', { userId: 'another-user' })], async id => { checked.push(id); if (id === infoId) throw new GmailApiError(400, 'invalid_grant'); });
  const result = await actions.getGmailInboxAction();
  assert.deepEqual(checked, [infoId, salesId], 'another user\'s mailbox is never checked');
  assert.match(result.syncError, /^info@us\.test: Gmail access expired/);
  assert.deepEqual(result.mailboxes.map(box => [box.email, box.unreadCount, box.needs.order, !!box.syncError]), [['info@us.test', 3, 0, true], ['sales@us.test', 4, 2, false]]);
  assert.equal(result.unreadCount, 7); assert.deepEqual(result.needs, { quotation: 0, order: 2 });
});

test('mailbox settings change only the chosen mailbox, and only for its owner', async () => {
  const decided = [mailbox(infoId, 'info@us.test', { autoPrepareDrafts: false }), mailbox(salesId, 'sales@us.test')];
  const { actions, updates } = inbox(decided, async () => {});
  await actions.disconnectGmailAction(salesId);
  assert.deepEqual(updates[0], ['delete', { where: { id: salesId, userId: 'owner' } }]);
  await actions.setGmailAutoPrepareAction(true);
  assert.deepEqual(updates[1][1].where.id.in, [salesId], 'answering the question never overrides an earlier No');
  await assert.rejects(actions.disconnectGmailAction());
});

async function callback(rows, emailAddress) {
  const writes = [];
  const gmailConnection = { findFirst: async ({ where }) => rows.find(row => matches(row, where)) ?? null, update: async args => writes.push(['update', args.where.id]), create: async args => writes.push(['create', args.data.email]) };
  const { GET } = load('src/app/api/gmail/callback/route', {
    '@/lib/check/requireAuth': { requireAuth: async () => ({ user: { id: 'owner' } }) },
    '@/lib/gmail/crypto': { encryptGmailSecret: value => value, validateGmailOAuthState: () => 'verifier' },
    '@/lib/gmail/google': { ...load('src/lib/gmail/google'), gmailConfiguration: () => ({ origin: 'http://localhost:3000', redirectUri: 'x' }), exchangeGmailToken: async () => ({ access_token: 'a', refresh_token: 'r', scope: scopes }), gmailGet: async () => ({ emailAddress }) },
    '@/lib/prisma/db': { prisma: { $transaction: async work => work({ gmailConnection }) } },
  });
  const response = await GET({ nextUrl: new URL('http://localhost:3000/api/gmail/callback?state=s&code=c'), cookies: { get: () => ({ value: 'cookie' }) } });
  assert.match(response.headers.get('location'), /gmail=connected/);
  return writes;
}

test('connecting another address adds it; connecting the same one renews it', async () => {
  // No delete is available to the route: removing a mailbox here would fail the test.
  assert.deepEqual(await callback(boxes(), 'orders@us.test'), [['create', 'orders@us.test']]);
  assert.deepEqual(await callback(boxes(), 'Sales@us.test'), [['update', salesId]]);
});

async function send(payload) {
  const used = [];
  const rows = boxes();
  const { POST } = load('src/app/api/gmail/send/route', {
    '@/lib/check/requireAuth': { requireAuth: async () => ({ user: { id: 'owner' } }) }, '@/lib/check/permissionPolicy': { hasPermission: () => true },
    '@/lib/security/sameOrigin': { isSameOrigin: () => true },
    '@/lib/gmail/access': { gmailAccess: async (userId, id) => { used.push(id); return { accessToken: id }; } },
    '@/lib/gmail/send': { GmailSendUncertainError: class extends Error {}, sendQuotationWithGmailReceipt: async (token, raw) => { used.push(token, Buffer.from(raw, 'base64url').toString().match(/^From: (.*)$/m)?.[1].trim()); return { id: 'sent' }; } },
    '@/lib/gmail/compose': { ...load('src/lib/gmail/compose'), getThreadHeaders: async () => ({ threadId: 't', messageId: '<a@b.test>', references: [], subject: 'RFQ' }) },
    '@/lib/prisma/db': { prisma: {
      gmailConnection: { findMany: async ({ where }) => rows.filter(row => matches(row, where)), count: async ({ where }) => rows.filter(row => matches(row, where)).length },
      gmailNotification: { findFirst: async ({ where }) => where.id === mailId && where.userId === 'owner' ? { threadId: 't', connectionId: salesId } : null, updateMany: async () => {} },
    } },
  });
  const form = new FormData();
  form.set('payload', JSON.stringify({ to: ['buyer@customer.test'], subject: 'Re: RFQ', body: 'Thank you', ...payload }));
  const response = await POST(new Request('http://localhost:3000/api/gmail/send', { method: 'POST', body: form }));
  return { status: response.status, used };
}

test('a reply leaves from the mailbox that received the email, whatever the browser asks for', async () => {
  const reply = await send({ mode: 'REPLY', notificationId: mailId, messageId: 'm1', mailboxId: infoId });
  assert.equal(reply.status, 200); assert.deepEqual(reply.used, [salesId, salesId, 'sales@us.test']);
});

test('a new email leaves from the chosen mailbox and is never sent from a guessed one', async () => {
  const chosen = await send({ mode: 'NEW', mailboxId: infoId });
  assert.equal(chosen.status, 200); assert.deepEqual(chosen.used, [infoId, infoId, 'info@us.test']);
  const unclear = await send({ mode: 'NEW' });
  assert.equal(unclear.status, 400); assert.deepEqual(unclear.used, []);
  assert.equal((await send({ mode: 'NEW', mailboxId: mailId })).status, 409);
});

test('short mailbox names stay distinguishable', () => {
  const { mailboxName } = load('src/components/dashboard/gmail/gmailUi');
  const all = [{ email: 'info@us.test' }, { email: 'info@them.test' }, { email: 'sales@us.test' }];
  assert.deepEqual(all.map(box => mailboxName(box.email, all)), ['info@us.test', 'info@them.test', 'sales']);
});
