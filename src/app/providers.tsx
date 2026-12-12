import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { Toaster } from '@/components/ui/sonner';
import type { GroupRepository, ViewerRepository } from '@/data';
import type {
  SharedGroupGateway,
  SharedGroupRefRepository,
} from '@/data/shared';
import { RepositoryProvider } from '@/features/groups/data';
import { createQueryClient } from '@/lib/query-client';

interface AppProvidersProps {
  repository: GroupRepository;
  viewerRepository?: ViewerRepository;
  sharedRefRepository?: SharedGroupRefRepository;
  sharedGateway?: () => Promise<SharedGroupGateway>;
  now?: () => string;
  newId?: () => string;
  queryClient?: QueryClient;
  children: ReactNode;
}

/** QueryClient + repository (with injectable clock and ids) + toaster. */
export function AppProviders({
  repository,
  viewerRepository,
  sharedRefRepository,
  sharedGateway,
  now,
  newId,
  queryClient,
  children,
}: AppProvidersProps) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <QueryClientProvider client={client}>
      <RepositoryProvider
        repository={repository}
        viewerRepository={viewerRepository}
        sharedRefRepository={sharedRefRepository}
        sharedGateway={sharedGateway}
        now={now}
        newId={newId}
      >
        {children}
        <Toaster />
      </RepositoryProvider>
    </QueryClientProvider>
  );
}
