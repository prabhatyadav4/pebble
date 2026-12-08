import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes } from 'react-router-dom';
import { apiClient } from './api/client';

function HomePage() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: apiClient.getHealth,
  });

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold text-ink">Pebble</h1>
      <p className="mt-3 text-pencil">Application scaffold</p>
      <p className="mt-8 text-sm text-pencil" role="status">
        {health.isPending
          ? 'Checking API…'
          : health.isError
            ? 'API unavailable'
            : `API status: ${health.data.status}`}
      </p>
      <Link className="mt-4 inline-block text-ink underline" to="/health">
        Health
      </Link>
    </main>
  );
}

function HealthPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold text-ink">Health check</h1>
      <Link className="mt-4 inline-block text-ink underline" to="/">
        Home
      </Link>
    </main>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/health" element={<HealthPage />} />
    </Routes>
  );
}
