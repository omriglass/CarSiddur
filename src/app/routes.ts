/**
 * Single source of truth for building app URLs. `src/app/router.tsx` (plus
 * `src/features/sadran/routes.tsx` / `src/features/member/routes.tsx`) is the
 * single source of truth for the route *patterns*; every builder here must
 * produce a pathname that matches one of those patterns exactly (enforced by
 * `routes.test.ts` via react-router's `matchPath`). Hand-built template
 * strings (`` `/sadran/${dept}/${week}/board` ``, `` `/requests/new?ride=${id}` ``,
 * …) are forbidden outside this file — see REFACTOR_BACKLOG.md §6.
 */

/** Appends only the query params that are actually present. */
function withQuery(path: string, params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, value);
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

export const paths = {
  sadran: {
    /** `/sadran/:dept/:week` — redirects straight to `.board()`; kept mainly as a `returnTo` safelist entry (`ProposalComposerScreen`). */
    week: (departmentId: string, weekStart: string) => `/sadran/${departmentId}/${weekStart}`,
    /** `?day=` opens that day, `?ride=` marks that ride (the change log's row link, REQ §13.161 d). */
    board: (departmentId: string, weekStart: string, opts: { day?: string; rideId?: string } = {}) =>
      withQuery(`/sadran/${departmentId}/${weekStart}/board`, { day: opts.day, ride: opts.rideId }),
    /** `?proposal=<id>` highlights and scrolls to that row (`ProposalsListScreen`). */
    proposals: (departmentId: string, weekStart: string, proposalId?: string) =>
      withQuery(`/sadran/${departmentId}/${weekStart}/proposals`, { proposal: proposalId }),
    composer: (departmentId: string, weekStart: string) => `/sadran/${departmentId}/${weekStart}/proposals/new`,
    publish: (departmentId: string, weekStart: string) => `/sadran/${departmentId}/${weekStart}/publish`,
    claims: (departmentId: string, weekStart: string, offerId?: string) =>
      offerId ? `/sadran/${departmentId}/${weekStart}/claims/${offerId}` : `/sadran/${departmentId}/${weekStart}/claims`,
    log: (departmentId: string, weekStart: string) => `/sadran/${departmentId}/${weekStart}/log`,
  },

  /**
   * `/siddur` | `/siddur/:dept` | `/siddur/:dept/:week` (`src/features/member/routes.tsx`).
   * `rideId` maps to the `?ride=` query param `SiddurPage` reads to open/focus
   * a specific ride's detail sheet on load; `day`/`groupId` map to
   * `?day=<day>&group=<id>` (`notification_default_url()`'s waitlist-group
   * deep link, REQ §13.75) which opens that day with the contested
   * waiting-list group's resolution sheet already open; `week` is only
   * meaningful once `dept` is also given (there is no bare `/siddur/:week`
   * route).
   */
  siddur: (opts: { dept?: string; week?: string; rideId?: string; day?: string; groupId?: string } = {}): string => {
    const { dept, week, rideId, day, groupId } = opts;
    let path = "/siddur";
    if (dept) path += `/${dept}`;
    if (dept && week) path += `/${week}`;
    return withQuery(path, { ride: rideId, day, group: groupId });
  },

  /**
   * `/siddur/:dept/archive` — read-only list of past siddurim (Archive of past
   * siddurim, owner decision 2026-09-10): past weeks disappear from the
   * regular week switcher/strip and live only here.
   */
  siddurArchive: (departmentId: string): string => `/siddur/${departmentId}/archive`,

  /**
   * `/my` — Home, the one member request/ride list (REQ §13 item 91, owner 2026-09-16, E3).
   * `focusId` maps to `?focus=<request_id>` (notification deep link, `notification_default_url`),
   * scrolled to and ring-highlighted by `HomePage`; `cancel` (REQ item 258 d, the chat) also opens its cancel confirmation.
   */
  /** `open`: open the focused request's ride (or the request) as on a tap; `week`: the week view opens on that week. */
  my: (focusId?: string, options: { cancel?: boolean; open?: boolean; week?: string } = {}): string =>
    withQuery("/my", { focus: focusId, cancel: options.cancel ? "1" : undefined, open: options.open ? "1" : undefined, week: options.week }),

  /** `/my/history` — read-only list of past requests/rides (REQ §13 item 91). */
  myHistory: (): string => "/my/history",
  /** `/my/archive` — past weeks in the week grid, read-only (owner 2026-10-11). */
  myArchive: (): string => "/my/archive",

  /** `/privacy` — public privacy policy, Hebrew or `?lang=en` (owner 2026-10-12; Google OAuth requirement). */
  privacy: (lang?: "en"): string => withQuery("/privacy", { lang }),
  /** `/terms` — public terms of use, Hebrew or `?lang=en` (owner 2026-10-12). */
  terms: (lang?: "en"): string => withQuery("/terms", { lang }),

  requests: {
    /**
     * `/requests` — redirects to `.my()`, preserving `?focus=`
     * (`RequestsRedirect`, REQ §13 item 91). Kept for old links/deep-link
     * compatibility; new code should call `paths.my()` directly.
     */
    list: (focusId?: string) => withQuery("/requests", { focus: focusId }),
    /**
     * `/requests/new`; `day`/`time` the
     * quick-request-from-slot prefill, `template` the repeating-request-suggestion prefill
     * (`v_request_template_suggestions`, all mutually exclusive in practice), `waitlist=1` the
     * waitlist checkbox. `end` ("להיות בבית עד") and `car` (preferred car) come with `day`/`time` from a two-tap span
     * on a grid (owner 2026-10-11).
     */
    new: (params: { week?: string; day?: string; time?: string; end?: string; car?: string; waitlist?: boolean; template?: string; group?: string } = {}) =>
      withQuery("/requests/new", {
        week: params.week,
        day: params.day,
        time: params.time,
        end: params.end,
        car: params.car,
        waitlist: params.waitlist ? "1" : undefined,
        template: params.template,
        group: params.group,
      }),
    edit: (requestId: string) => `/requests/${requestId}/edit`,
  },

  /** `/ride/:rideId` — one ride's details with "אני אקח" for a ride with no driver (REQ §13.170, the WhatsApp link). */
  ride: (rideId: string) => `/ride/${rideId}`,

  /** `/p/:token` — no-sign-in-required proposal answering (ARCHITECTURE.md §8). */
  proposalToken: (token: string) => `/p/${token}`,

  /**
   * `/cars/:carId` — car page (car care portal, REQUIREMENTS §6.6,
   * UX_FLOWS.md §5.11). `notification_default_url()`'s `car_care` deep-link
   * target; also linked from the admin cars list's car-name cell.
   */
  car: (carId: string) => `/cars/${carId}`,

  /** `/cars` — all-cars dashboard for car administrators and admins (REQ item 150 e, UX_FLOWS.md §5.14). */
  cars: (): string => "/cars",

  /** `/cars/checklist/:dept` — the department's handover checklist editor for car administrators and admins (REQ item 150 d, UX_FLOWS.md §5.15). */
  carChecklist: (dept: string): string => `/cars/checklist/${dept}`,

  /** `/cars/guides/:dept` — the department's guide topics ("איך עושים…") for car administrators and admins (REQ item 259, UX_FLOWS.md §5.16). */
  carGuideTopics: (dept: string): string => `/cars/guides/${dept}`,

  admin: {
    /** `/admin/errors` — admin-only list of browser errors from `client_errors` (E1, UX_FLOWS.md §5.13). */
    errors: (): string => "/admin/errors",
    /** `/admin/preferences` — admin-only counts of members' preferences (AN1, REQ item 225). */
    preferences: (): string => "/admin/preferences",
    /** `/admin/ask` — admin-only review of the chat's turns and the evaluation set (REQ item 258 f). */
    ask: (): string => "/admin/ask",
  },

  /** `/profile`; `?tab=details|prefs|look|notifications` opens a tab (REQ §13.198). */
  profile: (tab?: string): string => withQuery("/profile", { tab }),

  /** `/changelog` — every "מה חדש" entry, newest first (REQ §13.139 c). */
  changelog: (): string => "/changelog",

  /** `/inbox`; `?change=<rideChangeId>` is produced by `deepLinkFor` for `ride_change_id` notifications. */
  inbox: (changeId?: string) => withQuery("/inbox", { change: changeId }),

  /**
   * `/stats/:dept` — usage statistics for admins and department Sadranim
   * (owner request, UX_FLOWS.md §5.12); registered in
   * `src/features/member/routes.tsx` alongside `/cars/:carId` since it's
   * reachable by more than one role — the page itself gates access.
   */
  stats: (departmentId: string): string => `/stats/${departmentId}`,

  /** `/policy/:dept` — "הצג מדיניות": any member reads the department's policies (REQ §13.133); linked from the siddur's eye menu. */
  policy: (departmentId: string): string => `/policy/${departmentId}`,

  /** `/plan/:dept` — "תכנון קדימה" (REQ §13.154): the month view, reservations and "מתי הכי פנוי?"; linked from the siddur's and /my's eye menus. */
  plan: (departmentId: string): string => `/plan/${departmentId}`,
  /** `/plan/:dept/new?day=` — a new reservation for that day. */
  planReserve: (departmentId: string, day: string): string => `/plan/${departmentId}/new?day=${encodeURIComponent(day)}`,
  /** `/plan/:dept/:reservationId/edit` — edit one of my reservations. */
  planEdit: (departmentId: string, reservationId: string): string => `/plan/${departmentId}/${reservationId}/edit`,
};
