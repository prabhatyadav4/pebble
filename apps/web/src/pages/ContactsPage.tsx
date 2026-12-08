import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { phase3Client } from '../api/phase3-client';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

export function ContactsPage() {
  const { accessToken, user } = useAuth();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [nickname, setNickname] = useState('');
  const [requestAmount, setRequestAmount] = useState('');
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [nicknameDrafts, setNicknameDrafts] = useState<Record<string, string>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);

  const contacts = useQuery({
    queryKey: ['contacts', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to view your contacts.');
      return phase3Client.listContacts(accessToken);
    },
  });
  const search = useQuery({
    queryKey: ['user-search', accessToken, debouncedSearch],
    enabled: Boolean(accessToken && debouncedSearch.length >= 3),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to search users.');
      return phase3Client.searchUsers(accessToken, debouncedSearch);
    },
  });
  const requests = useQuery({
    queryKey: ['payment-requests', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to view payment requests.');
      return phase3Client.listPaymentRequests(accessToken);
    },
  });

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(searchText.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [searchText]);

  async function refreshLists() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['contacts', accessToken] }),
      queryClient.invalidateQueries({
        queryKey: ['payment-requests', accessToken],
      }),
    ]);
  }

  const addContact = useMutation({
    mutationFn: (publicId: string) => {
      if (!accessToken) throw new Error('Sign in to add a contact.');
      return phase3Client.addContact(accessToken, {
        publicId,
        nickname: nickname || undefined,
      });
    },
    onSuccess: async () => {
      setNickname('');
      setUsername('');
      setSearchText('');
      setError(null);
      await refreshLists();
    },
  });
  const updateContact = useMutation({
    mutationFn: ({
      contactId,
      input,
    }: {
      contactId: string;
      input: { favorite?: boolean; nickname?: string | null };
    }) => {
      if (!accessToken) throw new Error('Sign in to update contacts.');
      return phase3Client.updateContact(accessToken, contactId, input);
    },
    onSuccess: refreshLists,
  });
  const removeContact = useMutation({
    mutationFn: (contactId: string) => {
      if (!accessToken) throw new Error('Sign in to remove contacts.');
      return phase3Client.removeContact(accessToken, contactId);
    },
    onSuccess: refreshLists,
  });
  const createRequest = useMutation({
    mutationFn: (toUserId: string) => {
      if (!accessToken) throw new Error('Sign in to request Pebbles.');
      return phase3Client.createPaymentRequest(accessToken, {
        toUserId,
        amount: requestAmount,
      });
    },
    onSuccess: async () => {
      setRequestAmount('');
      setError(null);
      await refreshLists();
    },
  });
  const acceptRequest = useMutation({
    mutationFn: (requestId: string) => {
      if (!accessToken) throw new Error('Sign in to accept a request.');
      return phase3Client.acceptPaymentRequest(accessToken, requestId, pin);
    },
    onSuccess: async () => {
      setActiveRequestId(null);
      setPin('');
      setError(null);
      await Promise.all([
        refreshLists(),
        queryClient.invalidateQueries({
          queryKey: ['transactions', accessToken],
        }),
        queryClient.invalidateQueries({ queryKey: ['wallet', accessToken] }),
      ]);
    },
  });
  const declineRequest = useMutation({
    mutationFn: (requestId: string) => {
      if (!accessToken) throw new Error('Sign in to decline a request.');
      return phase3Client.declinePaymentRequest(accessToken, requestId);
    },
    onSuccess: refreshLists,
  });

  useEffect(() => {
    const mutationError =
      addContact.error ??
      updateContact.error ??
      removeContact.error ??
      createRequest.error ??
      acceptRequest.error ??
      declineRequest.error;
    if (mutationError) {
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : 'We could not complete that action.',
      );
    }
  }, [
    acceptRequest.error,
    addContact.error,
    createRequest.error,
    declineRequest.error,
    removeContact.error,
    updateContact.error,
  ]);

  function searchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchText(username);
  }

  if (!accessToken) {
    return <p role="status">Sign in to view your contacts.</p>;
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <SketchTag>Your people</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Contacts</h1>
        <p className="text-pencil">
          Save Pebble profiles, send payments, or ask someone to pay you.
        </p>
      </section>
      {error && (
        <p className="rounded-xl bg-shade p-4 text-ink" role="alert">
          {error}
          {!user?.hasPin && error.includes('transaction PIN') && (
            <>
              {' '}
              <Link className="underline" to="/set-pin">
                Set your PIN
              </Link>
            </>
          )}
        </p>
      )}

      <SketchCard className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">
          Find someone by username
        </h2>
        <form
          className="grid gap-3 sm:grid-cols-[1fr_auto]"
          onSubmit={searchSubmit}
        >
          <SketchInput
            autoComplete="off"
            label="Username"
            onChange={(event) => {
              setUsername(event.target.value);
              setSearchText(event.target.value);
            }}
            placeholder="Type at least 3 characters"
            value={username}
          />
          <SketchButton className="sm:mt-8" type="submit" variant="secondary">
            Search
          </SketchButton>
        </form>
        {search.isLoading && (
          <p className="text-pencil" role="status">
            Searching…
          </p>
        )}
        {search.error && (
          <p className="text-ink" role="alert">
            {search.error.message}
          </p>
        )}
        {search.data && (
          <ul className="divide-y divide-shade">
            {search.data.map((profile) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={profile.id}
              >
                <div>
                  <p className="font-medium">{profile.displayName}</p>
                  <p className="text-sm text-pencil">@{profile.username}</p>
                </div>
                <SketchButton
                  disabled={addContact.isPending}
                  onClick={() => addContact.mutate(profile.publicId)}
                  variant="secondary"
                >
                  Add contact
                </SketchButton>
              </li>
            ))}
            {search.data.length === 0 && (
              <li className="py-3 text-pencil">No users found.</li>
            )}
          </ul>
        )}
        <SketchInput
          label="Contact nickname (optional)"
          onChange={(event) => setNickname(event.target.value)}
          value={nickname}
        />
      </SketchCard>

      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">Saved contacts</h2>
        {contacts.isLoading && (
          <p className="text-pencil" role="status">
            Loading contacts…
          </p>
        )}
        {contacts.error && (
          <p className="text-ink" role="alert">
            {contacts.error.message}
          </p>
        )}
        {contacts.data?.length === 0 && (
          <SketchCard>
            <p className="text-pencil">
              No contacts yet. Search for a username to add someone.
            </p>
          </SketchCard>
        )}
        <ul className="grid gap-4 md:grid-cols-2">
          {contacts.data?.map((contact) => (
            <li key={contact.id}>
              <SketchCard className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-heading text-xl font-semibold">
                      {contact.nickname || contact.user.displayName}
                    </p>
                    <p className="text-sm text-pencil">
                      @{contact.user.username}
                    </p>
                  </div>
                  <button
                    aria-label={
                      contact.favorite
                        ? `Remove ${contact.user.displayName} from favorites`
                        : `Favorite ${contact.user.displayName}`
                    }
                    className="min-h-11 rounded-lg px-3 text-xl"
                    onClick={() =>
                      updateContact.mutate({
                        contactId: contact.id,
                        input: { favorite: !contact.favorite },
                      })
                    }
                    type="button"
                  >
                    {contact.favorite ? '★' : '☆'}
                  </button>
                </div>
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-sm underline underline-offset-4">
                    Edit nickname
                  </summary>
                  <form
                    className="space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      updateContact.mutate({
                        contactId: contact.id,
                        input: {
                          nickname:
                            nicknameDrafts[contact.id] ??
                            contact.nickname ??
                            '',
                        },
                      });
                    }}
                  >
                    <SketchInput
                      label="Nickname"
                      maxLength={60}
                      onChange={(event) =>
                        setNicknameDrafts((drafts) => ({
                          ...drafts,
                          [contact.id]: event.target.value,
                        }))
                      }
                      value={
                        nicknameDrafts[contact.id] ?? contact.nickname ?? ''
                      }
                    />
                    <SketchButton
                      disabled={updateContact.isPending}
                      type="submit"
                      variant="secondary"
                    >
                      Save nickname
                    </SketchButton>
                  </form>
                </details>
                <SketchInput
                  label="Request amount"
                  inputMode="numeric"
                  onChange={(event) => setRequestAmount(event.target.value)}
                  placeholder="Pebbles"
                  value={requestAmount}
                />
                <div className="flex flex-wrap gap-2">
                  <Link
                    className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 text-sm font-medium text-paper"
                    state={{ recipient: contact.user }}
                    to="/send"
                  >
                    Send
                  </Link>
                  <SketchButton
                    disabled={createRequest.isPending || !requestAmount}
                    onClick={() => createRequest.mutate(contact.user.id)}
                    variant="secondary"
                  >
                    Request
                  </SketchButton>
                  <SketchButton
                    disabled={removeContact.isPending}
                    onClick={() => removeContact.mutate(contact.id)}
                    variant="secondary"
                  >
                    Remove
                  </SketchButton>
                </div>
              </SketchCard>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">
          Payment requests
        </h2>
        {requests.isLoading && (
          <p className="text-pencil" role="status">
            Loading requests…
          </p>
        )}
        {requests.error && (
          <p className="text-ink" role="alert">
            {requests.error.message}
          </p>
        )}
        {requests.data?.length === 0 && (
          <SketchCard>
            <p className="text-pencil">No payment requests yet.</p>
          </SketchCard>
        )}
        <ul className="space-y-3">
          {requests.data?.map((request) => (
            <li key={request.id}>
              <SketchCard className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {request.direction === 'INCOMING'
                        ? `${request.counterparty.displayName} asked you to pay`
                        : `You asked ${request.counterparty.displayName} to pay`}
                    </p>
                    <p className="text-sm text-pencil">
                      {request.amount} Pebbles · {request.status.toLowerCase()}
                      {request.note ? ` · ${request.note}` : ''}
                    </p>
                  </div>
                  {request.direction === 'INCOMING' &&
                    request.status === 'PENDING' && (
                      <div className="flex gap-2">
                        <SketchButton
                          onClick={() => {
                            setActiveRequestId(request.id);
                            setError(null);
                          }}
                        >
                          Accept
                        </SketchButton>
                        <SketchButton
                          disabled={declineRequest.isPending}
                          onClick={() => declineRequest.mutate(request.id)}
                          variant="secondary"
                        >
                          Decline
                        </SketchButton>
                      </div>
                    )}
                </div>
                {activeRequestId === request.id && (
                  <form
                    className="flex flex-wrap items-end gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      acceptRequest.mutate(request.id);
                    }}
                  >
                    <SketchInput
                      autoComplete="current-password"
                      inputMode="numeric"
                      label="Transaction PIN"
                      maxLength={6}
                      onChange={(event) => setPin(event.target.value)}
                      pattern="[0-9]{4,6}"
                      required
                      type="password"
                      value={pin}
                    />
                    <SketchButton
                      disabled={acceptRequest.isPending}
                      type="submit"
                    >
                      {acceptRequest.isPending ? 'Paying…' : 'Confirm payment'}
                    </SketchButton>
                  </form>
                )}
              </SketchCard>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
