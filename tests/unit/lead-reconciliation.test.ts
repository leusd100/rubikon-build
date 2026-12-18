import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/leads/route';
import { company } from '../../app/data/company';
import { inquiryDirectionOptions } from '../../app/data/directions';
import { CONSENT_STORAGE_KEY } from '../../app/lib/consent';
import { acknowledgeSavedLead } from '../../app/lib/inquiry/submitAttempt';
import { SITEVERIFY_URL } from '../../app/lib/inquiry/turnstileVerify';

const sql = (file: string) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const inbox = sql('scripts/operations/lead-inbox.sql');
const findQa = sql('scripts/operations/find-qa-leads.sql');
const verify = sql('scripts/operations/verify-qa-lead.sql');

// Exercise the route's actual SQL and the operator queries against the shipped schema.
// Only the D1 transport, Turnstile and Telegram are stubbed. Never open a real database.
function localD1(db: DatabaseSync, afterMiss?: () => Promise<void>) {
  return {
    prepare(query: string) {
      const statement = db.prepare(query);
      return {
        bind(...values: SQLInputValue[]) {
          return {
            async first() {
              const row = statement.get(...values) ?? null;
              if (!row && afterMiss) await afterMiss();
              return row;
            },
            async run() {
              const { changes, lastInsertRowid } = statement.run(...values);
              return { meta: { changes, last_row_id: lastInsertRowid } };
            },
          };
        },
      };
    },
  };
}

const direction = inquiryDirectionOptions[0];
const contactMethod = 'Дзвінок';
const parameters = { contact_method: contactMethod.toLowerCase(), project_direction: direction };
async function postLead(submissionId: string, privacyVersion: string) {
  return POST(new Request('https://rubikonbuild.test/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' },
    body: JSON.stringify({
      name: 'QA Test', phone: '+380671234567', direction, contactMethod,
      consentAt: new Date().toISOString(), privacyVersion,
      turnstileToken: crypto.randomUUID(), submissionId,
    }),
  }));
}

async function submit(submissionId: string) {
  const response = await postLead(submissionId, company.privacyVersion);
  expect(response.status).toBe(200);
  return await response.json() as { id: number; isNew: boolean; ok: boolean };
}

describe('lead reconciliation across notification failures and analytics consent', () => {
  let db: DatabaseSync;
  const telegram = vi.fn(() => new Response(null, { status: 503 }));
  const originalBindings = { ...env };

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec(sql('migrations/0001_create_leads.sql'));
    Object.assign(env, {
      DB: localD1(db), IP_HASH_SALT: 'test', TURNSTILE_SECRET: 'test',
      TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_CHAT_ID: 'test',
    });
    telegram.mockClear();
    vi.stubGlobal('fetch', async (url: string) => {
      if (url === SITEVERIFY_URL) return Response.json({
        success: true, hostname: 'rubikonbuild.com', action: 'lead_submit',
      });
      if (url === 'https://api.telegram.org/bottest/sendMessage') return telegram();
      throw new Error('Unexpected outbound request');
    });
  });

  afterEach(() => {
    db.close();
    vi.unstubAllGlobals();
    for (const key of ['DB', 'IP_HASH_SALT', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'TURNSTILE_SECRET']) {
      if (!Object.hasOwn(originalBindings, key)) Reflect.deleteProperty(env, key);
    }
    Object.assign(env, originalBindings);
  });

  it('accepts the consent ID from an already open tab and rejects the editorial date', async () => {
    // Keep the pre-release payload independent of the current company config.
    const oldTab = await postLead(crypto.randomUUID(), '2026-09-19');
    expect(oldTab.status).toBe(200);
    expect(await oldTab.json()).toMatchObject({ ok: true, isNew: true });

    const wrongDate = await postLead(crypto.randomUUID(), '2026-12-08');
    expect(wrongDate.status).toBe(400);
    expect(await wrongDate.json()).toMatchObject({ error: 'validation', fields: ['privacyVersion'] });
    expect(db.prepare('SELECT privacy_version FROM leads').all()).toEqual([{ privacy_version: '2026-09-19' }]);
    expect(telegram).toHaveBeenCalledOnce();
  });

  it('refunds only the losing reservation when another request saves the same ID after lookup', async () => {
    const key = crypto.randomUUID();
    telegram.mockReturnValueOnce(new Response(null, { status: 200 }));
    // The outer request has already read "absent". Finish a competing POST before it reserves
    // a slot, so its INSERT hits the real UNIQUE constraint without depending on scheduling.
    let winner: Awaited<ReturnType<typeof submit>> | undefined;
    const afterMiss = vi.fn<() => Promise<void>>().mockImplementationOnce(async () => {
      winner = await submit(key);
    });
    Object.assign(env, { DB: localD1(db, afterMiss) });

    expect(await submit(key)).toEqual({ ok: true, id: 1, isNew: false });
    expect(winner).toEqual({ ok: true, id: 1, isNew: true });
    expect(db.prepare('SELECT id, submission_id FROM leads').all()).toEqual([{ id: 1, submission_id: key }]);
    expect(db.prepare('SELECT rowid FROM lead_submit_log').all()).toEqual([{ rowid: 1 }]);
    expect(telegram).toHaveBeenCalledOnce();
    expect(db.prepare('SELECT * FROM lead_notify_failures').all()).toEqual([]);
  });

  it('keeps a retry available after three submissions while rejecting a fourth new ID', async () => {
    const key = crypto.randomUUID();
    const first = await submit(key);
    await submit(crypto.randomUUID());
    await submit(crypto.randomUUID());
    const blocked = await postLead(crypto.randomUUID(), company.privacyVersion);
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ ok: false, error: 'rate_limited' });
    expect(await submit(key)).toEqual({ ok: true, id: first.id, isNew: false });
    expect(db.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 3 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM lead_submit_log').get()).toEqual({ n: 3 });
    expect(telegram).toHaveBeenCalledTimes(3);
  });

  it.each(['granted', 'denied'])('recovers a lost response once with analytics %s', async (analytics) => {
    const dataLayer: IArguments[] = [];
    vi.stubGlobal('window', {
      location: { hostname: 'rubikonbuild.com' }, dataLayer,
      localStorage: { getItem: (key: string) => key === CONSENT_STORAGE_KEY
        ? JSON.stringify({ analytics, advertising: 'denied' }) : null },
    });
    const key = crypto.randomUUID();
    const first = await submit(key);
    expect(first).toEqual({ ok: true, id: 1, isNew: true });
    // The first response never reached the form. Only the duplicate gets acknowledged.
    const retry = await submit(key);
    expect(retry).toEqual({ ok: true, id: first.id, isNew: false });
    expect(telegram).toHaveBeenCalledOnce();
    const acknowledged = new Set<number>();
    acknowledgeSavedLead(retry.id, key, acknowledged, parameters);
    acknowledgeSavedLead(retry.id, key, acknowledged, parameters);

    db.exec('PRAGMA query_only = ON');
    expect(db.prepare(inbox).all()).toEqual([{
      lead_id: 1, received_utc: expect.any(String), status: 'new', follow_up: 'check_telegram',
    }]);
    expect(db.prepare(verify).all()).toEqual([]);
    const rows = db.prepare(verify.replace('id = 0', 'id = 1')).all();
    expect(rows).toEqual([{ lead_id: 1, received_utc: expect.any(String), lead_submission_id: key }]);
    expect(dataLayer.map((command) => Array.from(command))).toEqual(analytics === 'granted'
      ? [['event', 'generate_lead', { ...parameters, lead_submission_id: rows[0].lead_submission_id }]]
      : []);
  });

  it('locates only unambiguous QA markers within the UTC day without exposing contact or analytics data', () => {
    const add = db.prepare(`
      INSERT INTO leads (name, created_at, details, submission_id, phone, contact_method, direction, consent_at, privacy_version)
      VALUES (?, ?, ?, ?, 'test', 'test', 'test', datetime('now'), 'test')
    `);
    const insert = (label: string, time: string, details = JSON.stringify({
      comment: `QA RUBIKON — тест, не телефонувати. Перевірка ${label} від 01.11.2026.`,
    })) => add.run('QA RUBIKON ' + label, time, details, crypto.randomUUID());
    insert('A', '2026-11-01 00:00:00');
    insert('B', '2026-11-01 23:59:59');
    insert('A', '2026-11-02 00:00:00');
    insert('A', '2026-11-01 09:00:00', 'invalid');
    insert('A', '2026-11-01 09:00:00', '{"comment":"other"}');
    const lookup = db.prepare(findQa.replaceAll('YYYY-MM-DD', '2026-11-01'));
    expect(lookup.all()).toEqual([
      { scenario: 'A', matches: 1, lead_id: 1, received_utc: '2026-11-01 00:00:00' },
      { scenario: 'B', matches: 1, lead_id: 2, received_utc: '2026-11-01 23:59:59' },
    ]);
    insert('B', '2026-11-01 23:59:59');
    db.exec('PRAGMA query_only = ON');
    expect(lookup.all()[1]).toEqual({ scenario: 'B', matches: 2, lead_id: null, received_utc: null });
    expect(db.prepare(findQa).all()).toEqual(['A', 'B'].map((scenario) => ({
      scenario, matches: 0, lead_id: null, received_utc: null,
    })));
  });

  it('pages past 100 leads without skipping an ID or treating two failed notifications as two leads', () => {
    db.exec(`
      WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM numbers WHERE n<101)
      INSERT INTO leads (submission_id, name, phone, contact_method, direction, consent_at, privacy_version)
      SELECT 'test-' || n, 'Test', 'test', 'test', 'test', datetime('now'), 'test' FROM numbers;
      INSERT INTO lead_notify_failures (lead_id, channel) VALUES (100, 'telegram'), (100, 'telegram');
      PRAGMA query_only = ON;
    `);
    const firstPage = db.prepare(inbox).all();
    expect(firstPage.map((row) => row.lead_id)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(firstPage.at(-1)?.follow_up).toBe('check_telegram');
    expect(db.prepare(inbox.replace('l.id > 0', 'l.id > 100')).all()).toEqual([
      expect.objectContaining({ lead_id: 101, follow_up: 'verify_receipt' }),
    ]);
  });

  it('keeps leads visible if the failure log cannot be written and after the next successful delivery', async () => {
    db.exec("CREATE TRIGGER fail_log BEFORE INSERT ON lead_notify_failures BEGIN SELECT RAISE(ABORT, 'unavailable'); END");
    await submit(crypto.randomUUID());
    telegram.mockReturnValueOnce(new Response(null, { status: 200 }));
    await submit(crypto.randomUUID());
    expect(telegram).toHaveBeenCalledTimes(2);
    expect(db.prepare('SELECT COUNT(*) AS n FROM lead_notify_failures').get()).toEqual({ n: 0 });
    db.exec('PRAGMA query_only = ON');
    const rows = db.prepare(inbox).all();
    expect(rows.map(({ lead_id, follow_up }) => [lead_id, follow_up])).toEqual([
      [1, 'verify_receipt'], [2, 'verify_receipt'],
    ]);
    expect(db.prepare(inbox.replace('l.id > 0', 'l.id > 1')).all()).toEqual([rows[1]]);
  });
});
