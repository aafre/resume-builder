import { Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { lazyRoute } from '../utils/lazyRoute';

const load = async () => ({ default: () => <h1>Page</h1> });
const show = (Route: ReturnType<typeof lazyRoute>) =>
  render(<Suspense fallback="loading"><Route /></Suspense>);

it('renders without a fallback once preloaded, and still lazy-loads otherwise', async () => {
  const preloaded = lazyRoute(load);
  await preloaded.preload();
  const { unmount } = show(preloaded);
  expect(screen.getByRole('heading').textContent).toBe('Page');
  unmount();

  const cold = show(lazyRoute(load));
  expect(cold.container.textContent).toBe('loading');
  expect(await cold.findByText('Page')).toBeTruthy();
});
