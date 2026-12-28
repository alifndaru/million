import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  authEnabled: boolean | null; // null = still checking
  login: (password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

/**
 * The password is sent once to /api/auth/login and never stored in the browser.
 * The session lives in an httpOnly cookie that JavaScript cannot read.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authEnabled, setAuthEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    void check();
  }, []);

  async function check() {
    try {
      const res = await fetch('/api/auth/check');
      const data = await res.json();
      setAuthEnabled(data.authEnabled);
      if (!data.authEnabled) {
        setIsAuthenticated(true);
        return;
      }
      // a valid session cookie answers 200 on any protected route
      const probe = await fetch('/api/wallets', { credentials: 'include' });
      setIsAuthenticated(probe.ok);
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
      if (data.ok) setIsAuthenticated(true);
      return data;
    } catch {
      return { ok: false, message: 'Koneksi gagal' };
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
    setIsAuthenticated(false);
  }

  return (
    <AuthContext.Provider value={{ isAuthenticated, authEnabled, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
