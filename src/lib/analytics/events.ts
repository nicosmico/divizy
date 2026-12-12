import type { CurrencyCode, SplitType } from '@/domain';

/** Same values as `SharedRole` (data/shared), repeated so `lib` imports no data layer. */
export type SharedRoleName = 'edit' | 'view';

/** Where the person tapped "install". */
export type InstallSource = 'header' | 'card' | 'faq';

/** Where "Registrar pagos" was turned on. */
export type PaymentsEnabledSource = 'balances_card' | 'group_settings';

/** What the person chose in the browser's install dialog. */
export type InstallOutcome = 'accepted' | 'dismissed';

/**
 * Same values as `InstallPlatform` (features/install). Repeated here so `lib`
 * does not import a feature: the compiler checks the install code passes
 * values that fit.
 */
export type InstallPlatformName =
  | 'installed'
  | 'android-prompt'
  | 'ios-safari'
  | 'ios-chrome'
  | 'ios-other'
  | 'in-app'
  | 'android-other'
  | 'unsupported';

/**
 * The only events Divizy sends, with the exact properties each one may carry.
 * There is deliberately no free-form field: a name, an amount or a description
 * cannot be passed by accident because no event has a place for them.
 * `undefined` means "no properties".
 */
export interface AnalyticsEvents {
  $pageview: undefined;
  group_created: { currency: CurrencyCode; member_count: number };
  expense_added: { split_mode: SplitType; member_count: number };
  payment_recorded: undefined;
  /** "Registrar pagos" turned on (ADR 0014), and from where. */
  payments_enabled: { source: PaymentsEnabledSource };
  /** "Ahora no" on the card that invites to turn it on. */
  payments_card_dismissed: undefined;
  share_link_created: undefined;
  shared_link_opened: undefined;
  snapshot_copied: undefined;
  summary_shared: undefined;
  install_card_shown: undefined;
  install_card_dismissed: undefined;
  /** Tapped install (or opened the guide): interest, not an install. */
  install_clicked: { platform: InstallPlatformName; source: InstallSource };
  /** The browser's install dialog was answered (Android / Chromium). */
  install_prompt_answered: {
    outcome: InstallOutcome;
    source: InstallSource;
  };
  /** The browser confirmed the install (`appinstalled`; Chromium only). */
  app_installed: undefined;
  /** First run in standalone mode on this device (also works on iPhone). */
  first_opened_as_app: undefined;
  /** Shared groups (ADR 0015). None carries ids, codes, names or amounts. */
  shared_group_created: undefined;
  /** Entered a Shared group with a link (`shared_link_opened` is the snapshot link). */
  shared_group_joined: { role: SharedRoleName };
  shared_link_rotated: { role: SharedRoleName };
  shared_group_left: undefined;
  pending_expense_synced: undefined;
  pending_expense_rejected: undefined;
  edit_conflict_shown: undefined;
  invalid_expense_shown: undefined;
}

export type AnalyticsEventName = keyof AnalyticsEvents;

/** Rest arguments of `track`: nothing for events without properties. */
export type TrackArgs<E extends AnalyticsEventName> =
  AnalyticsEvents[E] extends undefined ? [] : [props: AnalyticsEvents[E]];

/** What `posthog-js` itself may send besides our events. Anything else is dropped. */
export const ALLOWED_EVENT_NAMES: ReadonlySet<string> = new Set<string>([
  '$pageview',
  '$exception',
  'group_created',
  'expense_added',
  'payment_recorded',
  'payments_enabled',
  'payments_card_dismissed',
  'share_link_created',
  'shared_link_opened',
  'snapshot_copied',
  'summary_shared',
  'install_card_shown',
  'install_card_dismissed',
  'install_clicked',
  'install_prompt_answered',
  'app_installed',
  'first_opened_as_app',
  'shared_group_created',
  'shared_group_joined',
  'shared_link_rotated',
  'shared_group_left',
  'pending_expense_synced',
  'pending_expense_rejected',
  'edit_conflict_shown',
  'invalid_expense_shown',
] satisfies (AnalyticsEventName | '$exception')[]);

/** Properties added to every event, from the device (see `getUsageContext`). */
export interface UsageContext {
  /** `'1'` to `'9'`, `'10+'`, or `'unknown'` when the device cannot count. */
  visit_number: string;
  /** Opened as an installed app. */
  standalone: boolean;
}
