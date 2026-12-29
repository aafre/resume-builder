import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

// Error messages configuration - defined outside component to prevent re-creation
const AUTH_ERROR_MESSAGES: Record<string, { message: string; duration: number }> = {
  bad_oauth_state: {
    message: 'Sign-in link expired or already used. Please try signing in again.',
    duration: 6000,
  },
  otp_expired: {
    message: 'Sign-in link expired or already used. Please try signing in again.',
    duration: 6000,
  },
  access_denied: {
    message: 'Sign-in was cancelled. Please try again.',
    duration: 5000,
  },
};

const DEFAULT_AUTH_ERROR = {
  message: 'Sign-in failed. Please try again.',
  duration: 5000,
};

/**
 * AuthCallback handles OAuth/magic link redirects from Supabase.
 *
 * Flow:
 * 1. User initiates sign-in → stored return path in sessionStorage
 * 2. Supabase redirects to /auth/callback with tokens or error params
 * 3. This component:
 *    - On error: shows toast, redirects to /
 *    - On success: waits for auth state, redirects to stored path
 *
 * Supabase automatically processes URL hash/params via detectSessionInUrl.
 * We just need to handle errors and redirect after auth state updates.
 */
const AuthCallback: React.FC = () => {
  const navigate = useNavigate();
  const { search, hash } = useLocation();
  // OAuth errors arrive in the query string, email link errors in the hash
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.slice(1));
  const error = query.get('error') || fragment.get('error');
  const errorCode = query.get('error_code') || fragment.get('error_code');
  const { isAuthenticated, loading } = useAuth();
  const [errorHandled, setErrorHandled] = useState(false);

  // Check for auth errors in the URL
  useEffect(() => {
    if (error || errorCode) {
      // Look up error message from config, fall back to default
      const errorDetails = AUTH_ERROR_MESSAGES[errorCode || ''] || DEFAULT_AUTH_ERROR;

      toast.error(errorDetails.message, {
        duration: errorDetails.duration,
        id: 'auth-error', // Prevent duplicate toasts
      });

      // Clean up and redirect to home
      sessionStorage.removeItem('auth-return-to');
      setErrorHandled(true);
      navigate('/', { replace: true });
    }
  }, [error, errorCode, navigate]);

  // Handle successful auth - redirect to stored path
  useEffect(() => {
    // Skip if we handled an error or still loading
    if (errorHandled || loading) return;

    // Skip if there are error params (will be handled by error effect)
    if (error || errorCode) return;

    // Wait for authentication to complete
    if (isAuthenticated) {
      const returnTo = sessionStorage.getItem('auth-return-to') || '/';
      sessionStorage.removeItem('auth-return-to');
      navigate(returnTo, { replace: true });
    }
  }, [isAuthenticated, loading, errorHandled, error, errorCode, navigate]);

  // Show loading spinner while processing
  return (
    <div className="min-h-screen flex items-center justify-center bg-chalk">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
        <p className="text-ink/60">Completing sign-in...</p>
      </div>
    </div>
  );
};

export default AuthCallback;
