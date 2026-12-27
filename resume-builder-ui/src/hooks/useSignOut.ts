import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { REVIEW_KEY } from '../utils/resumeReview';

/** Stored reviews hold resume text, which must not stay behind for the next person. */
function forgetReviews() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(REVIEW_KEY)) sessionStorage.removeItem(key);
    }
  } catch {
    // storage blocked, so nothing was stored
  }
}

/** Sign out, drop cached queries, and land on home. Errors toast in AuthContext. */
export function useSignOut() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return async () => {
    try {
      await signOut();
      queryClient.clear();
      forgetReviews();
      navigate('/', { replace: true });
    } catch (error) {
      console.error('Sign out error:', error);
    }
  };
}
