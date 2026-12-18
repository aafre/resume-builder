import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCloudSave } from '../useCloudSave';
import { apiClient } from '../../lib/api-client';

vi.mock('../../lib/supabase', () => ({ supabase: null }));

const data = (name: string) => ({
  contact_info: { name, location: '', email: '', phone: '' },
  sections: [],
  template_id: 'modern-no-icons',
});
const icon = new File(['x'], 'a.png', { type: 'image/png' });

describe('useCloudSave unload flush', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset().mockResolvedValue(new Response('{"resume_id":"r1"}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    apiClient.setSession({ access_token: 'tok' } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const render = () =>
    renderHook(({ resumeData }) =>
      useCloudSave({ resumeId: 'r1', resumeData, icons: { 'a.png': icon }, enabled: true, session: {} }),
      { initialProps: { resumeData: data('A') } });

  it('pagehide before the debounce fires sends a keepalive save without icons', async () => {
    const { rerender } = render();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); // initial save
    fetchMock.mockClear();

    rerender({ resumeData: data('AB') });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/resumes');
    expect(init.keepalive).toBe(true);
    expect(init.headers.Authorization).toBe('Bearer tok');
    const body = JSON.parse(init.body);
    expect(body.contact_info.name).toBe('AB');
    expect('icons' in body).toBe(false); // omitted, so the backend keeps stored icons

    // Debounce was cancelled: no second save.
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a re-render with unchanged data does not cancel the pending save', async () => {
    const { rerender } = render();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    fetchMock.mockClear();

    rerender({ resumeData: data('AB') });
    rerender({ resumeData: data('AB') }); // new object, same content (parent re-render)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].keepalive).toBeFalsy();
  });
});
