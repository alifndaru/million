import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  authEnabled: boolean | null; // null = loading
  login: (password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authEnabled, setAuthEnabled] = useState<boolean | null>(null);

  // Check if auth is enabled on mount
  useEffect(() => {
    checkAuth();
  }, []);

  async function checkAuth() {
    try {
      const res = await fetch('/api/auth/check');
      const data = await res.json();
      setAuthEnabled(data.authEnabled);

      if (!data.authEnabled) {
        setIsAuthenticated(true); // No auth = always authenticated
        return;
      }

      // Try to access a protected route to see if we have valid session
      const healthRes = await fetch('/api/wallets', { credentials: 'include' });
      setIsAuthenticated(healthRes.ok);
    } catch {
      setAuthEnabled(false);
      setIsAuthenticated(true);
    }
  }

  async function login(password: string): Promise<{ ok: boolean; message?: string }> {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (data.ok) {
        setIsAuthenticated(true);
        // Store password in localStorage for API calls that need header auth
        localStorage.setItem('million_auth', password);
      }
      return data;
    } catch (err) {
      return { ok: false, message: 'Connection failed' };
    }
  }

  async function logout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
    localStorage.removeItem('million_auth');
    setIsAuthenticated(false);
  }

  return (
    <AuthContext.Provider value={{ isAuthenticated, authEnabled, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
