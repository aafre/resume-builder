import { afterEach, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSignOut } from '../useSignOut';

const signOut = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ signOut }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ clear: vi.fn() }) }));

afterEach(() => sessionStorage.clear());

it('leaves no review or wizard answers for the next person', async () => {
  sessionStorage.setItem('efr-review-1', 'x');
  sessionStorage.setItem('resume-steps', 'x');
  sessionStorage.setItem('unrelated', 'x');
  await renderHook(() => useSignOut()).result.current();
  expect(signOut).toHaveBeenCalled();
  expect(Object.keys(sessionStorage)).toEqual(['unrelated']);
});
