import { QueryClient } from '@tanstack/react-query';
import {
  render,
  renderHook,
  screen,
  type RenderHookResult,
  type RenderResult,
} from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';

import { AppRoutes } from '@/app/router';
import {
  InMemoryGroupRepository,
  InMemoryViewerRepository,
  type GroupRepository,
  type ViewerRepository,
} from '@/data';
import {
  InMemorySharedBackend,
  InMemorySharedGroupRefRepository,
  type SharedGroupGateway,
  type SharedGroupRefRepository,
} from '@/data/shared';
import type { Group, ViewerChoice } from '@/domain';
import { createQueryClient } from '@/lib/query-client';
import { TestProviders } from './test-providers';

export const TEST_NOW = '2026-05-01T10:00:00.000Z';

/** Deterministic ids: `id1`, `id2`... */
export function createIdSequence(prefix = 'id'): () => string {
  let n = 0;
  return () => `${prefix}${++n}`;
}

/** Current route of the render, e.g. `/groups/g1/members`. */
export function currentPath(): string {
  return screen.getByTestId('pathname').textContent ?? '';
}

/** Current query string of the render, e.g. `?f=mine` (empty when there is none). */
export function currentSearch(): string {
  return screen.getByTestId('search').textContent ?? '';
}

export interface RenderWithProvidersOptions {
  /** Initial URL. Default `/`. */
  route?: string;
  /** Groups the repository starts with (ignored if `repository` is given). */
  groups?: Group[];
  repository?: GroupRepository;
  /**
   * Saved "who am I" choices, by `group:<id>`. Unless
   * `askViewer` is set, every group given above also starts with
   * `{ none: true }`, so "¿Quién eres?" does not cover the screen being tested.
   */
  viewers?: Record<string, ViewerChoice>;
  /** Leave the groups without a saved choice: the sheet opens. */
  askViewer?: boolean;
  viewerRepository?: ViewerRepository;
  /** Shared group references on this phone. Default: empty, in memory. */
  sharedRefRepository?: SharedGroupRefRepository;
  /** This phone's gateway. Default: a new phone on its own in-memory backend. */
  sharedGateway?: SharedGroupGateway;
  now?: () => string;
  newId?: () => string;
  queryClient?: QueryClient;
}

function seededViewers(
  options: RenderWithProvidersOptions
): Record<string, ViewerChoice> {
  const seeded: Record<string, ViewerChoice> = {};
  if (!options.askViewer) {
    for (const g of options.groups ?? [])
      seeded[`group:${g.id}`] = { none: true };
  }
  return { ...seeded, ...options.viewers };
}

function resolve(options: RenderWithProvidersOptions) {
  return {
    viewerRepository:
      options.viewerRepository ??
      new InMemoryViewerRepository(seededViewers(options)),
    repository:
      options.repository ?? new InMemoryGroupRepository(options.groups),
    sharedRefRepository:
      options.sharedRefRepository ?? new InMemorySharedGroupRefRepository(),
    sharedGateway: (() => {
      const gateway =
        options.sharedGateway ?? new InMemorySharedBackend().phone();
      return () => Promise.resolve(gateway);
    })(),
    queryClient: options.queryClient ?? createQueryClient(),
    now: options.now ?? (() => TEST_NOW),
    newId: options.newId ?? createIdSequence(),
    route: options.route ?? '/',
  };
}

export interface RenderWithProvidersResult extends RenderResult {
  user: UserEvent;
  repository: GroupRepository;
  viewerRepository: ViewerRepository;
  sharedRefRepository: SharedGroupRefRepository;
  queryClient: QueryClient;
}

/**
 * Renders `ui` (the whole `<AppRoutes />` by default) with every provider the
 * app has: QueryClient, repository (in memory), fixed clock and ids, toaster
 * and a `MemoryRouter`. Use `currentPath()` to assert navigation.
 */
export function renderWithProviders(
  ui: ReactElement = <AppRoutes />,
  options: RenderWithProvidersOptions = {}
): RenderWithProvidersResult {
  const providers = resolve(options);
  const result = render(<TestProviders {...providers}>{ui}</TestProviders>);
  return {
    ...result,
    user: userEvent.setup(),
    repository: providers.repository,
    viewerRepository: providers.viewerRepository,
    sharedRefRepository: providers.sharedRefRepository,
    queryClient: providers.queryClient,
  };
}

/** Same providers for testing a hook: `renderHookWithProviders(() => useGroup('g1'), { groups })`. */
export function renderHookWithProviders<Result>(
  hook: () => Result,
  options: RenderWithProvidersOptions = {}
): RenderHookResult<Result, unknown> & {
  repository: GroupRepository;
  queryClient: QueryClient;
} {
  const providers = resolve(options);
  const result = renderHook(hook, {
    wrapper: ({ children }) => (
      <TestProviders {...providers}>{children}</TestProviders>
    ),
  });
  return {
    ...result,
    repository: providers.repository,
    queryClient: providers.queryClient,
  };
}
