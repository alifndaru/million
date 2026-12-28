import { useState } from 'react';
import { useAuth } from '../lib/auth';

export function Login() {
  const { login } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const result = await login(password);
    setLoading(false);

    if (!result.ok) {
      setError(result.message || 'Login failed');
    }
  }

  return (
    <div className="min-h-screen bg-deck flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="panel p-6">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold text-bright tracking-wide">million</h1>
            <p className="text-sm text-dim mt-1">Dashboard Tracker Whale</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="password" className="block text-sm text-dim mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 bg-deck2 border border-line rounded text-bright focus:border-neon focus:outline-none"
                placeholder="Masukkan password"
                autoFocus
              />
            </div>

            {error && (
              <div className="text-loss text-sm">{error}</div>
            )}

            <button
              type="submit"
              disabled={loading || !password}
              className="w-full btn py-2 disabled:opacity-50"
            >
              {loading ? 'Masuk...' : 'Masuk'}
            </button>
          </form>
        </div>

        <p className="text-xs text-dim text-center mt-4">
          Set APP_PASSWORD di .env untuk ganti password
        </p>
      </div>
    </div>
  );
}
