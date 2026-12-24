import { afterEach, expect, it, vi } from 'vitest';
import { readJourney } from './collectProductJourney.mjs';

afterEach(() => vi.unstubAllGlobals());

it('keeps counts of ordered users separate from permission errors for event totals', async () => {
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    requests.push(url);
    const payload = JSON.parse(String(options.body));
    if (url.endsWith(':runFunnelReport')) {
      expect(payload.funnel.isOpenFunnel).toBe(false);
      expect(payload.funnel.steps.at(-1).filterExpression.funnelEventFilter.eventName).toBe('first_action_saved');
      return Response.json({ funnelTable: { rows: [
        { dimensionValues: [{ value: '1. signin_viewed' }], metricValues: [{ value: '9' }] },
        { dimensionValues: [{ value: '6. first_action_saved' }], metricValues: [{ value: '2' }] },
      ] } });
    }
    return new Response(null, { status: 403 });
  });
  const result = await readJourney('fixture');
  expect(requests).toHaveLength(6);
  expect(result.ota).toEqual({ status: 'forbidden' });
  expect(result.funnel).toMatchObject({ status: 'ok', counts: { signin_viewed: 9, first_action_saved: 2 } });
  expect(result.operations).toEqual({ status: 'forbidden' });
});

it('shows the Spark billing restriction without issuing a Cloud Monitoring request', async () => {
  const { collectOperations } = await import('./collectAdminOperations.mjs');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const result = await collectOperations(null, Date.UTC(2026, 10, 25));
  expect(Object.keys(result.metrics)).toHaveLength(5);
  expect(Object.values(result.metrics)).toEqual(Array(5).fill({ status: 'billing_required' }));
  expect(fetch).not.toHaveBeenCalled();
});

it('preserves observed zero bytes and distinguishes absent counters from HTTP failures', async () => {
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => {
    const report = JSON.parse(String(options.body));
    if (report.metrics?.[0].name === 'eventValue') {
      expect(report.dimensionFilter.andGroup.expressions[0].filter.fieldName).toBe('hostName');
      return Response.json({ rows: [{ dimensionValues: [{ value: 'web_hosting_bytes' }],
        metricValues: [{ value: '0' }, { value: '2' }] }], metadata: { subjectToThresholding: true } });
    }
    return new Response(null, { status: 429 });
  });
  const report = await readJourney('fixture');
  expect(report.traffic).toEqual({ status: 'ok', counts: { web_hosting_bytes: 0 }, limited: true });
  expect(report.opens.status).toBe('limited');
});


it('collects missing OTA runtime channels separately from update failures', async () => {
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => {
    const payload = JSON.parse(String(options.body));
    const keys = payload.dimensionFilter?.filter?.inListFilter?.values;
    if (!keys?.includes('ota_failed')) return new Response(null, { status: 403 });
    expect(keys).toContain('ota_channel_missing');
    return Response.json({ rows: [
      { dimensionValues: [{ value: 'ota_failed' }], metricValues: [{ value: '2' }] },
      { dimensionValues: [{ value: 'ota_channel_missing' }], metricValues: [{ value: '5' }] },
    ] });
  });
  expect((await readJourney('fixture')).ota).toMatchObject({ status: 'ok', counts: { ota_failed: 2, ota_channel_missing: 5 } });
});
