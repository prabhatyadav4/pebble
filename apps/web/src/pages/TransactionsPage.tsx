import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  ledgerTransactionTypeSchema,
  type TransactionItem,
  type TransactionQuery,
} from '@pebble/shared';
import { phase3Client } from '../api/phase3-client';
import { useAuth } from '../auth/AuthContext';
import { PebbleAmount } from '../design-system/PebbleAmount';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

function dayStart(value: string): string | undefined {
  return value ? new Date(`${value}T00:00:00.000Z`).toISOString() : undefined;
}

function dayEnd(value: string): string | undefined {
  return value ? new Date(`${value}T23:59:59.999Z`).toISOString() : undefined;
}

export function TransactionsPage() {
  const { accessToken } = useAuth();
  const [type, setType] = useState<TransactionQuery['type'] | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [status, setStatus] = useState<TransactionQuery['status'] | ''>('');
  const [filters, setFilters] = useState<TransactionQuery>({ limit: 20 });
  const [selected, setSelected] = useState<TransactionItem | null>(null);

  const transactions = useInfiniteQuery({
    queryKey: ['transactions', accessToken, filters],
    enabled: Boolean(accessToken),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      if (!accessToken) {
        throw new Error('Sign in to view transaction history.');
      }
      return phase3Client.getTransactions(accessToken, {
        ...filters,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({
      limit: 20,
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
      ...(dayStart(fromDate) ? { from: dayStart(fromDate) } : {}),
      ...(dayEnd(toDate) ? { to: dayEnd(toDate) } : {}),
      ...(counterparty.trim() ? { counterparty: counterparty.trim() } : {}),
    });
  }

  const items = transactions.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SketchTag>Every pebble, accounted for</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">
          Transaction history
        </h1>
      </section>

      <SketchCard>
        <form
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
          onSubmit={applyFilters}
        >
          <label className="space-y-2 text-sm font-medium">
            <span>Type</span>
            <select
              className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-3"
              onChange={(event) =>
                setType(
                  event.target.value
                    ? ledgerTransactionTypeSchema.parse(event.target.value)
                    : '',
                )
              }
              value={type}
            >
              <option value="">All types</option>
              {ledgerTransactionTypeSchema.options.map((transactionType) => (
                <option key={transactionType} value={transactionType}>
                  {transactionType.replaceAll('_', ' ').toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium">
            <span>Status</span>
            <select
              className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-3"
              onChange={(event) =>
                setStatus(event.target.value === 'COMPLETED' ? 'COMPLETED' : '')
              }
              value={status}
            >
              <option value="">All statuses</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium">
            <span>From</span>
            <input
              className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-3"
              onChange={(event) => setFromDate(event.target.value)}
              type="date"
              value={fromDate}
            />
          </label>
          <label className="space-y-2 text-sm font-medium">
            <span>To</span>
            <input
              className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-3"
              onChange={(event) => setToDate(event.target.value)}
              type="date"
              value={toDate}
            />
          </label>
          <label className="space-y-2 text-sm font-medium">
            <span>Counterparty public ID</span>
            <input
              className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-3"
              onChange={(event) => setCounterparty(event.target.value)}
              value={counterparty}
            />
          </label>
          <div className="flex items-end">
            <SketchButton className="w-full" type="submit">
              Apply filters
            </SketchButton>
          </div>
        </form>
      </SketchCard>

      {transactions.isLoading && (
        <p className="text-pencil" role="status">
          Gathering your history…
        </p>
      )}
      {transactions.error && (
        <p className="text-ink" role="alert">
          {transactions.error.message}
        </p>
      )}
      {!transactions.isLoading && items.length === 0 && (
        <SketchCard>
          <p className="text-pencil">
            No completed transactions match these filters.
          </p>
        </SketchCard>
      )}
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id}>
            <button
              className="w-full text-left"
              onClick={() => setSelected(item)}
              type="button"
            >
              <SketchCard className="flex flex-wrap items-center justify-between gap-4 transition-colors hover:bg-shade/40">
                <div>
                  <p className="font-medium">{item.label}</p>
                  <p className="text-sm text-pencil">
                    {item.counterparty
                      ? `${item.direction === 'OUTGOING' ? 'To' : 'From'} ${item.counterparty.displayName}`
                      : item.type.replaceAll('_', ' ').toLowerCase()}
                    {' · '}
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </div>
                <PebbleAmount
                  className={
                    item.direction === 'OUTGOING' ? 'text-pencil' : 'text-ink'
                  }
                  size={24}
                  value={
                    item.direction === 'OUTGOING'
                      ? -BigInt(item.amount)
                      : BigInt(item.amount)
                  }
                />
              </SketchCard>
            </button>
          </li>
        ))}
      </ul>
      {transactions.hasNextPage && (
        <SketchButton
          className="w-full"
          disabled={transactions.isFetchingNextPage}
          onClick={() => void transactions.fetchNextPage()}
          variant="secondary"
        >
          {transactions.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </SketchButton>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/40">
          <section
            aria-labelledby="transaction-detail-title"
            aria-modal="true"
            className="h-full w-full max-w-lg space-y-6 overflow-y-auto bg-paper p-6 shadow-xl"
            role="dialog"
          >
            <div className="flex items-center justify-between gap-4">
              <h2
                className="font-heading text-2xl font-semibold"
                id="transaction-detail-title"
              >
                Payment detail
              </h2>
              <button
                aria-label="Close transaction details"
                className="min-h-11 rounded-lg px-3 underline"
                onClick={() => setSelected(null)}
                type="button"
              >
                Close
              </button>
            </div>
            <PebbleAmount
              size={32}
              value={
                selected.direction === 'OUTGOING'
                  ? -BigInt(selected.amount)
                  : BigInt(selected.amount)
              }
            />
            <dl className="space-y-4">
              <Detail label="Status" value="Completed" />
              <Detail label="Type" value={selected.label} />
              <Detail
                label="Date"
                value={new Date(selected.createdAt).toLocaleString()}
              />
              <Detail
                label="Counterparty"
                value={
                  selected.counterparty
                    ? `${selected.counterparty.displayName} (@${selected.counterparty.username})`
                    : 'Pebble system'
                }
              />
              <Detail label="Note" value={selected.note || 'No note'} />
              <Detail label="Reference" value={selected.id} />
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-pencil">{label}</dt>
      <dd className="break-all font-medium">{value}</dd>
    </div>
  );
}
