import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { getFirebaseServices, isFirebaseConfigured } from '../firebase/config';

interface AuthContextValue {
  isConfigured: boolean;
  user: User | null;
  isAuthLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '');
    if (code === 'auth/popup-blocked') {
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized in Firebase Authentication settings.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while signing in. Check your connection and try again.';
    }
  }
  return 'Could not complete Google Sign-In. Please try again.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const services = getFirebaseServices();
    if (!services) {
      setIsAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(
      services.auth,
      (nextUser) => {
        setUser(nextUser);
        setIsAuthLoading(false);
      },
      () => {
        setIsAuthLoading(false);
      },
    );

    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    setAuthError(null);
    try {
      await signInWithPopup(services.auth, services.googleProvider);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        ((error as { code?: unknown }).code === 'auth/popup-closed-by-user' ||
          (error as { code?: unknown }).code === 'auth/cancelled-popup-request')
      ) {
        return;
      }
      setAuthError(formatAuthError(error));
    }
  }, []);

  const signOut = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    setAuthError(null);
    try {
      await firebaseSignOut(services.auth);
    } catch {
      setAuthError('Could not sign out. Please try again.');
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isFirebaseConfigured,
        user,
        isAuthLoading,
        authError,
        signInWithGoogle,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
