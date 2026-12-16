import { afterEach, describe, expect, it, vi } from 'vitest';
import { company } from '../../../app/data/company';
import type { InquiryAttachment } from '../../../app/lib/inquiry/attachment';
import { inquiryPayload, sendLead } from '../../../app/lib/inquiry/leadRequest';
import { attemptSubmissionId } from '../../../app/lib/inquiry/submitAttempt';

function fields() {
  const form = new FormData();
  form.set('name', '  Тест  ');
  form.set('phone', ' +380671234567 ');
  form.set('direction', 'Ангари');
  form.set('comment', ' Деталі ');
  return form;
}

const brief: InquiryAttachment = {
  kind: 'hangar-configuration', version: '1', title: 'Ангар', headline: '20 м',
  text: 'Ширина: 20 м', sections: [], editHref: '#configurator',
  dimensionsField: { mode: 'manual' }, data: { schema: 'hangar', version: 1 },
};

describe('inquiry business payload', () => {
  it('keeps only trimmed business fields and ignores non-text entries', () => {
    const form = fields();
    form.set('location', new Blob(['ignored']));
    form.set('privacyConsent', 'accepted');
    form.set('companyWebsite', '  ');
    expect(inquiryPayload(form, 'Telegram', null)).toStrictEqual({
      name: 'Тест', phone: '+380671234567', contactMethod: 'Telegram', direction: 'Ангари',
      details: { location: '', dimensions: '', cooperation: '', startDate: '', comment: 'Деталі' },
    });
  });

  it('rejects a filled honeypot before requesting a token', () => {
    const form = fields();
    form.set('companyWebsite', 'example.org');
    expect(inquiryPayload(form, 'Telegram', brief)).toBeNull();
  });

  it('includes the brief text and API metadata in the retry key but ignores presentation changes', () => {
    const payload = inquiryPayload(fields(), 'Telegram', brief);
    expect(payload?.details).toMatchObject({
      configuration: brief.text, attachment: { kind: brief.kind, version: brief.version, data: brief.data },
    });
    const previous = { id: 'same', signature: JSON.stringify(payload) };
    const retry = (attachment: InquiryAttachment | null) =>
      attemptSubmissionId(previous, JSON.stringify(inquiryPayload(fields(), 'Telegram', attachment)), 'first', () => 'new');
    expect(retry({ ...brief, title: 'Інша назва' })).toBe('same');
    expect(retry({ ...brief, text: 'Ширина: 24 м' })).toBe('new');
    expect(retry({ ...brief, version: '2' })).toBe('new');
    expect(retry(null)).toBe('new');
  });
});

describe('lead request', () => {
  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const post = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', post);
    const payload = inquiryPayload(fields(), 'Telegram', brief);
    if (!payload) throw new Error('Expected a valid request');
    const request = {
      payload, submissionId: 'retry-key', sourcePage: '/angary', consentAt: '2026-12-15T01:00:00Z',
      attribution: {
        landingPage: '/', referrer: '',
        utm: { source: 'qa', medium: '', campaign: '', term: '', content: '' },
        clickIds: { gclid: '', gbraid: '', wbraid: '' },
      },
      getToken: vi.fn(async () => 'fresh-token'),
    };
    return { post, request };
  }

  it('accepts a recovered save and sends the original key, consent and attribution with a fresh token', async () => {
    const { post, request } = setup();
    post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json({ ok: true, id: 42, isNew: false }));
    request.getToken.mockResolvedValueOnce('first-token');
    expect(await sendLead(request)).toEqual({ outcome: 'error' });
    expect(await sendLead(request)).toEqual({ outcome: 'saved', id: 42 });
    const [url, options] = post.mock.calls[1];
    expect(url).toBe('/api/leads');
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toStrictEqual({
      ...request.payload, ...request.attribution, submissionId: request.submissionId,
      sourcePage: request.sourcePage, consentAt: request.consentAt, privacyVersion: company.privacyVersion,
      companyWebsite: '', turnstileToken: 'fresh-token',
    });
  });

  it('uses the submission time when the consent timestamp is missing', async () => {
    const { post, request } = setup();
    post.mockResolvedValueOnce(Response.json({ ok: true, id: 42 }));
    const before = Date.now();
    await sendLead({ ...request, consentAt: '' });
    const { consentAt } = JSON.parse(String(post.mock.calls[0][1]?.body));
    expect(Date.parse(consentAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(consentAt)).toBeLessThanOrEqual(Date.now());
  });

  it('does not send a request if the challenge fails', async () => {
    const { post, request } = setup();
    request.getToken.mockRejectedValueOnce(new Error('challenge'));
    expect(await sendLead(request)).toEqual({ outcome: 'verification' });
    expect(post).not.toHaveBeenCalled();
  });

  it.each(['verification', 'verification_unavailable'])('distinguishes %s from an uncertain save', async (error) => {
    const { post, request } = setup();
    post.mockResolvedValueOnce(Response.json({ ok: false, error }, { status: 403 }));
    expect(await sendLead(request)).toEqual({ outcome: 'verification' });
  });

  it('requires both HTTP success and an explicit save confirmation', async () => {
    const { post, request } = setup();
    for (const response of [Response.json({ ok: true }, { status: 500 }), Response.json({ ok: false }), new Response('invalid')]) {
      post.mockResolvedValueOnce(response);
      expect(await sendLead(request)).toEqual({ outcome: 'error' });
    }
  });
});
