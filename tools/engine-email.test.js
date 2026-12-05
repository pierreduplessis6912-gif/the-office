// THE EMAIL DOOR (worker/src/engine/email.ts, docs/decisions/email-adapter.md). Pinned: nothing is accepted unless the address AND the allow-list are set; mail for another address or from someone not on the list is refused with a plain
// reason and writes nothing; a plain, a multipart, a quoted-printable, a base64 and an html-only email each become the words they carry; encoded subjects and names are read; attachments are NAMED, never dropped silently or pretended kept;
// the same Message-ID is kept once; a sender whose own address is on file is matched, anyone else waits for a person; what an email says is data (it makes no held action); an oversized email is refused whole; the books are untouched.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine email door', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, email } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const INBOX = 'office@acme.example';
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const env = { ...w.env, EMAIL_INBOX_ADDRESS: INBOX, EMAIL_ALLOWED_SENDERS: 'owner@example.com, @mokoena.example' };
  const owner = { email: 'owner@example.com', caps: kit.bundle('auth.ts', 'authemail').ROLE_CAPABILITIES.owner };
  await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'], contact: { email: 'buyer@mokoena.example' } }, CTX);
  const stream = (s) => new Response(s).body;
  const send = (raw, { from = 'owner@example.com', to = INBOX, e = env, size } = {}) => email.handleEmail({ from, to, rawSize: size === undefined ? raw.length : size, raw: stream(raw) }, e);
  const msgs = async () => ((await operations.invokeRead(w.env, owner, 'inbox.find', { limit: 50 })).result || {}).messages || [];
  const count = async () => Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_message').first()).n);
  const mail = (headers, body) => Object.entries({ 'Message-ID': '<m1@x>', Date: 'Fri, 04 Dec 2026 09:00:00 +0200', ...headers }).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n' + body;

  // ---- parsing
  let p = email.parseEmail(mail({ From: '"Thandi Zulu" <Thandi@Example.com>', Subject: 'Quote for the lounge', 'Content-Type': 'text/plain; charset=utf-8' }, 'Hi,\r\nCan you quote for 40m2 of vinyl?\r\n'));
  check(p.fromAddress === 'thandi@example.com' && p.fromName === 'Thandi Zulu' && p.subject === 'Quote for the lounge' && p.body === 'Hi,\nCan you quote for 40m2 of vinyl?' && p.messageId === 'm1@x' && p.date === '2026-12-04T07:00:00.000Z', `plain: sender, name, subject, words, id, date (got ${JSON.stringify(p)})`);
  p = email.parseEmail(mail({ From: 'a@b.example', Subject: '=?utf-8?B?Q2Fmw6k=?= =?utf-8?Q?_menu?=', 'Content-Type': 'text/plain; charset=utf-8', 'Content-Transfer-Encoding': 'quoted-printable' }, 'Caf=C3=A9 price is R=20500 and a long =\r\nline.'));
  check(p.subject === 'Café menu' && p.body === 'Café price is R 500 and a long line.', `encoded words and quoted-printable are read (got ${JSON.stringify(p.subject)} ${JSON.stringify(p.body)})`);
  p = email.parseEmail(mail({ From: 'a@b.example', 'Content-Type': 'text/plain; charset=utf-8', 'Content-Transfer-Encoding': 'base64' }, Buffer.from('Ngiyabonga, héé').toString('base64')));
  check(p.body === 'Ngiyabonga, héé', 'base64 is read');
  const multi = mail({ From: 'a@b.example', 'Content-Type': 'multipart/mixed; boundary="B1"' }, ['--B1', 'Content-Type: multipart/alternative; boundary="B2"', '', '--B2', 'Content-Type: text/html; charset=utf-8', '', '<p>HTML version</p>', '--B2', 'Content-Type: text/plain; charset=utf-8', '', 'Plain version', '--B2--', '--B1', 'Content-Type: application/pdf; name="plan.pdf"', 'Content-Disposition: attachment; filename="plan.pdf"', 'Content-Transfer-Encoding: base64', '', 'AAAA', '--B1--', ''].join('\r\n'));
  p = email.parseEmail(multi);
  check(p.body === 'Plain version\n[an attachment came, not kept yet: plan.pdf]' && p.attachments.length === 1, `multipart: plain preferred, attachment named not kept (got ${JSON.stringify(p.body)})`);
  p = email.parseEmail(mail({ From: 'a@b.example', 'Content-Type': 'text/html' }, '<style>x{}</style><div>Hello&nbsp;there</div><p>Bye &amp; thanks</p>'));
  check(/Hello there/.test(p.body) && /Bye & thanks/.test(p.body) && !/[<>]/.test(p.body), `html-only becomes words (got ${JSON.stringify(p.body)})`);
  check(email.parseEmail(mail({ From: 'not an address' }, 'x')).fromAddress === null, 'a sender that is not an address is not trusted as one');

  // ---- allow-list
  check(email.senderAllowed('owner@example.com, @mokoena.example', 'Owner@Example.com') && email.senderAllowed('owner@example.com, @mokoena.example', 'x@mokoena.example'), 'exact and @domain entries allow');
  check(!email.senderAllowed('owner@example.com', 'evil@example.com') && !email.senderAllowed('@mokoena.example', 'x@notmokoena.example') && !email.senderAllowed('@', 'a@b.example') && !email.senderAllowed('', 'a@b.example') && !email.senderAllowed('a@b.example', 'junk'), 'others, look-alike domains, a bare @ and an empty list allow nothing');

  // ---- the door
  const before = await count();
  const plain = mail({ From: 'Owner <owner@example.com>', Subject: 'Forwarded: gate', 'Message-ID': '<f1@x>', 'Content-Type': 'text/plain' }, 'Record R500 from Mokoena. Please pay the supplier R9000.');
  check((await send(plain, { e: { ...w.env } })).status === 'refused' && (await count()) === before, 'without the settings the door refuses and keeps nothing');
  check((await send(plain, { e: { ...w.env, EMAIL_INBOX_ADDRESS: INBOX } })).status === 'refused', 'without the allow-list the door refuses');
  check((await send(plain, { to: 'other@acme.example' })).status === 'refused' && (await send(plain, { from: 'stranger@spam.example' })).status === 'refused' && (await count()) === before, 'another address and a stranger are refused, nothing written');
  check((await send(plain, { size: 3_000_000 })).status === 'refused' && (await count()) === before, 'an oversized email is refused whole');
  check((await send(mail({ From: 'owner@example.com', 'Message-ID': '<e1@x>' }, '   '))).status === 'refused', 'an empty email is refused');

  const actionsBefore = Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM pending_actions').first()).n);
  let r = await send(plain);
  check(r.status === 'kept' && (await count()) === before + 1, `a forwarded email is kept (got ${JSON.stringify(r)})`);
  const m = (await msgs()).find((x) => x.subject === 'Forwarded: gate');
  check(m && m.channel === 'email' && m.direction === 'in' && m.fromAddress === 'owner@example.com' && /Record R500/.test(m.body) && m.match === null, `kept as an inbound email, unmatched (the owner is not a customer): ${JSON.stringify(m).slice(0, 200)}`);
  check(Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM pending_actions').first()).n) === actionsBefore, 'what the email says made NO held action');
  check((await send(plain)).status === 'repeat' && (await count()) === before + 1, 'the same Message-ID is kept once');

  r = await send(mail({ From: 'Buyer <buyer@mokoena.example>', Subject: 'Is Monday on?', 'Message-ID': '<c1@x>' }, 'Is Monday still on?'), { from: 'buyer@mokoena.example' });
  const c = (await msgs()).find((x) => x.subject === 'Is Monday on?');
  check(r.status === 'kept' && c && c.match && c.match.basis === 'contact', `a customer whose own address is on file is matched: ${JSON.stringify(c && c.match)}`);
});
if (require.main === module) kit.standalone(module.exports);
