import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCloudSave, takeUnsavedEdit } from '../useCloudSave';
import { apiClient } from '../../lib/api-client';

vi.mock('../../lib/supabase', () => ({ supabase: null }));

const data = (name: string) => ({
  contact_info: { name, location: '', email: '', phone: '' },
  sections: [],
  template_id: 'modern-no-icons',
});
const icon = new File(['x'], 'a.png', { type: 'image/png' });

describe('useCloudSave keeps unsaved edits', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    // Only what the hook uses: faking everything hangs Node 20's fetch until it runs out of memory
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    sessionStorage.clear();
    fetchMock.mockReset().mockResolvedValue(new Response('{"resume_id":"r1"}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    apiClient.setSession({ access_token: 'tok' } as never);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  type Props = {
    resumeData: ReturnType<typeof data>;
    icons?: Record<string, File | string>;
    resumeId?: string | null;
    enabled?: boolean;
  };
  const render = (props: Partial<Props> = {}) =>
    renderHook(({ resumeData, icons = { 'a.png': icon }, resumeId = 'r1', enabled = true }: Props) =>
      useCloudSave({ resumeId, resumeData, icons, enabled, session: {} }),
      { initialProps: { resumeData: data('A'), ...props } });

  const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  const fire = (event: 'pagehide' | 'hidden') => act(async () => {
    if (event === 'pagehide') {
      window.dispatchEvent(new Event('pagehide'));
    } else {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
  const sent = () => fetchMock.mock.calls.map(([, init]) => ({ keepalive: !!init.keepalive, ...JSON.parse(init.body) }));

  // Mounted and past the initial save, so nothing is unsaved
  const renderSaved = async () => {
    const hook = render();
    await tick();
    fetchMock.mockClear();
    return hook;
  };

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

    // Page survived: the debounced full save still follows, with icons
    await tick();
    expect(sent().map(b => [b.keepalive, 'icons' in b])).toEqual([[true, false], [false, true]]);
  });

  it('pagehide while a save is in flight sends a keepalive save', async () => {
    const { rerender } = await renderSaved();
    fetchMock.mockReturnValueOnce(new Promise(() => {}));

    rerender({ resumeData: data('AB') });
    await tick();
    await fire('pagehide');

    expect(sent().map(b => b.keepalive)).toEqual([false, true]);
    expect(sent()[1].contact_info.name).toBe('AB');
  });

  it('hiding the tab still results in a full save containing a new icon', async () => {
    const { rerender } = await renderSaved();

    rerender({ resumeData: data('A'), icons: { 'b.png': 'data:image/png;base64,eA==' } });
    await fire('hidden');
    await tick();

    expect(sent().at(-1)).toMatchObject({ keepalive: false, icons: [{ filename: 'b.png' }] });
  });

  it('hidden followed by pagehide sends one flush', async () => {
    const { rerender } = await renderSaved();

    rerender({ resumeData: data('AB') });
    await fire('hidden');
    await fire('pagehide');

    expect(sent().map(b => b.keepalive)).toEqual([true]);
  });

  it('pagehide with nothing unsaved sends nothing', async () => {
    await renderSaved();
    await fire('pagehide');
    await fire('hidden');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('unmount with a pending edit saves it', async () => {
    const { rerender, unmount } = await renderSaved();

    rerender({ resumeData: data('AB') });
    await act(async () => { unmount(); });

    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ keepalive: false, contact_info: { name: 'AB' }, icons: [{ filename: 'a.png' }] });
  });

  it('leaves the edit for a reload that beats the closing save, once and briefly', async () => {
    const { rerender } = await renderSaved();
    rerender({ resumeData: data('AB') });
    await fire('pagehide');
    expect(takeUnsavedEdit('r1')).toEqual({ contact_info: data('AB').contact_info, sections: [] });
    expect(takeUnsavedEdit('r1')).toBeNull();

    rerender({ resumeData: data('ABC') });
    await fire('pagehide');
    vi.setSystemTime(Date.now() + 61_000);
    expect(takeUnsavedEdit('r1')).toBeNull();
  });

  it('drops the leftover edit once a full save lands', async () => {
    const { rerender } = await renderSaved();
    fetchMock.mockImplementation(async () => new Response('{"resume_id":"r1"}', { status: 200 }));
    rerender({ resumeData: data('AB') });
    await fire('hidden');
    await tick();
    expect(takeUnsavedEdit('r1')).toBeNull();
  });

  it('a disabled hook sends nothing', async () => {
    const { rerender, unmount } = render({ enabled: false });
    rerender({ resumeData: data('AB'), enabled: false });
    await fire('pagehide');
    await tick();
    await act(async () => { unmount(); });
    expect(fetchMock).not.toHaveBeenCalled();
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
