/**
 * Canonical Hebrew UI dictionary (CLAUDE.md hard rule 3: UI strings live only
 * here, via `t()`). Seeded from `docs/UX_FLOWS.md` §10. Solver reason
 * strings live in `src/solver/reasons.ts`; templated notification/WhatsApp
 * copy and catalog names are seeded DB data — neither belongs here.
 *
 * A few glossary entries in §10 name both a screen/field itself and a child
 * of that same path (e.g. `field.destination` and `field.destination.freeText`).
 * A plain object can't hold both a string leaf and children at the same key,
 * so those are flattened here (`field.destinationFreeText`, `field.oneWayTo`,
 * `field.oneWayFrom`) — the Hebrew copy is unchanged, only the key shape.
 */
import { heAdmin } from "./he.admin";
import { heCarChecklist } from "./he.carChecklist";
import { heCarGuides } from "./he.carGuides";
import { heCarsOverview } from "./he.carsOverview";
import { heCarTasks } from "./he.carTasks";
import { hePlanning } from "./he.planning";
import { heLegal } from "./he.legal";
import { heMember } from "./he.member";
import { heSadran } from "./he.sadran";

import type { CarFuelType, NotificationEvent } from "@/lib/enums";

// `requests.status_reason` is a free-text column (no SQL enum), so there is
// no generated type to mirror. This TS-only list is grepped from every
// UPPER_SNAKE literal assigned to `status_reason` across `supabase/migrations/
// *.sql`; `statusReason` below is typed `satisfies Record<StatusReasonCode,
// string>` so a code missing its Hebrew label fails `npm run typecheck`.
// Renderers must fall back to `he.statusReasonUnknown` (never the raw code)
// for any value not in this list (e.g. a future DB-only code not yet mirrored
// here).
export const STATUS_REASON_CODES = [
  "ASK_TO_JOIN_TEMP_CAR",
  "AUTO_APPROVED",
  "AUTO_APPROVED_FREE_CAR",
  "CANCELLED_BY_MEMBER",
  "CLOSED_BY_SADRAN",
  "CLOSE_UNDONE",
  "DENIED_BY_SADRAN",
  "DRIVER_CLAIMED",
  "MEMBER_PLACED",
  "DUPLICATE_OVERLAP",
  "DUPLICATE_WITHDRAWN",
  "EXTERNAL",
  "FREED_SLOT_APPROVED",
  "FREED_SLOT_AUTO",
  "GUEST_NOW_DRIVES",
  "HOST_EDITED",
  "NO_HOME_LOCATION",
  "PROPOSAL_APPLIED",
  "PROPOSAL_APPLIED_PENDING_ASSIGNMENT",
  "RIDE_CANCELLED",
  "SADRAN_ASSIGNED",
  "SADRAN_EDIT",
  "SADRAN_MANUAL",
  "SADRAN_REMOVED_DRIVER",
  "SADRAN_UNASSIGNED",
  "SERIES_CAR_UNAVAILABLE",
  "SERIES_PLACED",
  "SERIES_SHORTENED",
  "UNMET_NEEDS_DRIVER",
  "UNSAFE_ISSUE",
  "WAITLISTED_CHILD_SEAT_CARS_BUSY",
  "WAITLISTED_CONTESTED",
  "WAITLISTED_LARGE_TRUNK_BUSY",
  "WAITLISTED_NOT_AT_ORIGIN",
  "WAITLISTED_NOT_CHOSEN",
  "WAITLISTED_NO_CAR",
  "WAITLISTED_NO_FITTING_CAR",
  "WAITLISTED_ONE_WAY",
  "WAITLISTED_PUBLISHED_DAY",
  "WAITLISTED_SEAT_CARS_BUSY",
  "WAITLISTED_SERIES_NO_CAR",
  "WAITLIST_RESOLVED",
  "WAITLIST_RESOLVED_DRIVER",
  "WAITLIST_RESOLVED_PASSENGER",
  "WITHDRAWN_BY_MEMBER",
] as const;
export type StatusReasonCode = (typeof STATUS_REASON_CODES)[number];

export const he = {
  timeField: { hourListLabel: "שעה", minuteListLabel: "דקות" },
  departmentContext: { copyFrom: "העתקת רשימות ממחלקה", blankDepartment: "מחלקה ריקה", copyHelp: "יועתקו יעדים, סוגי נסיעות ומדיניות. הרשימות יהיו עצמאיות; לאחר היצירה ניתן לשנות את נקודת המוצא.", label: "מחלקה", viewOnly: "צפייה בלבד", noMembership: "כדי להגיש בקשה למחלקה זו יש להצטרף אליה דרך מנהל/ת המערכת." },
  tableView: {
    cards: "כרטיסיות", table: "טבלה", label: "תצוגת הסידור",
    zoomIn: "הגדלת הטבלה", zoomOut: "הקטנת הטבלה", resetZoom: "איפוס גודל הטבלה",
    landscape: "תצוגה לרוחב", exitLandscape: "יציאה מתצוגה לרוחב",
    rotateHint: "לתצוגה לרוחב, סובבו את הטלפון. אם המסך לא מסתובב, בטלו את נעילת הסיבוב במכשיר.",
  },
  publicationFlow: {
    cancel: "ביטול הפרסום",
    cancelTitle: "ביטול פרסום או פתיחת בקשות",
    reopen: "פתיחה מחדש לבקשות",
    unpublish: "ביטול פרסום בלבד",
    reopenHelp: "הסידור יוסתר מהחברים וחלון הבקשות ייפתח מחדש. השיבוצים יישמרו לעריכה בלוח.",
    unpublishHelp: "הסידור יוסתר מהחברים ויישאר לעריכה בלוח. חלון הבקשות יישאר סגור.",
    reopenClosedHelp: "חלון הבקשות ייפתח מחדש. השיבוצים יישמרו לעריכה בלוח.",
    /** UP1 (owner 2026-12-03): published days go back to draft one by one; opening for requests never unpublishes. */
    unpublishDays: "ביטול פרסום ימים",
    unpublishDaysHelp: "הימים שנבחרו יוסתרו מהחברים ויחזרו לעריכה בלוח. השיבוצים נשמרים. {{count}} אנשים בנסיעות של הימים האלה יקבלו הודעה.",
    unpublishDaysConfirm: "ביטול פרסום",
    reopened: "חלון הבקשות נפתח מחדש",
    confirmCancel: "אישור הביטול",
    cancelled: "הפרסום בוטל והשיבוצים נשמרו",
    allQuestion: "לפרסם את כל הסידור?",
    allYes: "כן, פרסום הכול",
    onlyReady: "רק ימים מוכנים",
    selectDays: "בחירת ימים לפרסום",
    selectedPublish: "פרסום הימים שנבחרו",
    readiness: "{{count}} מתוך 7 ימים מוכנים לפרסום",
    allReady: "כל הבקשות קיבלו מענה. אפשר לפרסם את כל הסידור.",
    ready: "מוכן לפרסום",
    published: "כבר פורסם",
    unresolved: "{{count}} בקשות ללא מענה",
    unsolved: "{{count}} בקשות שטרם נפתרו",
    unsolvedOne: "בקשה אחת שטרם נפתרה",
    pending: "{{count}} הצעות ללא תשובה",
    pendingOne: "הצעה אחת ללא תשובה",
    unresolvedOne: "בקשה אחת ללא מענה",
    missingDriverOne: "נסיעה אחת ללא נהג/ת",
    answeredElsewhere: "{{count}} בקשות נענו בדחייה או בפתרון חיצוני",
    answeredElsewhereOne: "בקשה אחת נענתה בדחייה או בפתרון חיצוני",
    // R20B7 (owner 2026-11-14): a sent proposal blocks its day; the Sadran can mark them agreed to publish.
    pendingBlockTitle: "הצעות שעוד לא נענו — הימים שלהן לא יפורסמו",
    pendingBlockHelp: "חכו לתשובה, בטלו את ההצעה בלוח, או — אם כבר סיכמתם עם החברים — סמנו שהן אושרו.",
    agreeAll: "סימון כל ההצעות כמאושרות",
    agreeAllTitle: "לסמן את כל ההצעות כמאושרות?",
    agreeAllHelp: "{{count}} הצעות יסומנו כאילו החברים אישרו אותן, והשינויים ייכנסו לסידור. מתאים כשכבר סיכמתם איתם בעל פה.",
    agreeAllConfirm: "כן, סמנו כמאושרות",
    agreeAllDone: "כל ההצעות סומנו כמאושרות",
    agreeAllPartial: "{{applied}} מתוך {{total}} הצעות אושרו; השאר כבר לא אפשריות — בדקו בלוח",
    missingDriver: "{{count}} נסיעות ללא נהג/ת",
    placedCount: "שובצו {{placed}} מתוך {{total}} בקשות",
    conflicts: "{{count}} התנגשויות — יש לפתור לפני פרסום",
    noSelection: "יש לבחור לפחות יום אחד",
    driverlessTitle: "יש עדיין נסיעות ללא נהג/ת. לפרסם בכל זאת?",
    driverlessHelp: "הנסיעות ללא נהג/ת יפורסמו מסומנות כחסרות נהג/ת, ואפשר להשלים נהג/ת גם אחרי הפרסום.",
    unresolvedTitle: "לפרסם למרות הבקשות שטרם קיבלו מענה?",
    unresolvedHelp: "בימים שנבחרו יש בקשות ללא מענה, הצעות שממתינות לתשובה או נסיעות ללא נהג/ת. השיבוצים יפורסמו והבקשות הפתוחות יישארו לטיפול.",
    confirmUnresolved: "כן, לפרסם בכל זאת",
    backToBoard: "חזרה ללוח",
    partialHint: "רק הימים שנבחרו יפורסמו. אפשר להוסיף ימים בהמשך.",
    dayUnpublished: "הסידור ליום הזה עדיין לא פורסם",
    /** The diagonal stamp repeated over a day that is not published yet (owner 2026-10-26: not a banner one can ignore). */
    watermark: "טרם פורסם",
  },
  siddurCar: {
    replacementName: "{{name}} (חלופי)",
    replacementTag: "(חלופי)",
    /** RC2 (owner 2026-12-04): the yellow marker in front of a replacement's code / plate, like the car menu's "רכב חלופי". */
    replacementChip: "חלופי",
    withCode: "{{name}} · {{code}}",
  },
  /**
   * Swap cars on a day by dragging car names (REQ §13.92, owner batch
   * 2026-09-24 S1). Shared by the Sadran board and the member siddur grid —
   * `CarSwapDialog` (`src/components/`) and the `WeekGrid` car-header
   * drag/menu affordance both read from here.
   */
  carSparkle: {
    label: "נשטף לאחרונה",
  },
  carSwap: {
    carMenuLabel: "תפריט הרכב {{car}}",
    dayCarsLabel: "רכבי היום",
    carReportItem: "דיווח / טיפול ברכב",
    carPageItem: "דף הרכב",
    swapWithCar: "החלפה עם {{car}}",
    /** Owner 2026-11-13: one submenu instead of one item per car. */
    swapWithMenu: "החלפה עם…",
    dialogTitle: "החלפת {{carA}} ו{{carB}}",
    dialogDay: "ביום {{day}}",
    movedCount: "יועברו {{count}} נסיעות",
    noRidesToMove: "אין נסיעות להעברה",
    fromCarHeading: "מ{{car}}",
    unknownRide: "הנסיעה",
    /** REQ §13.186 c: one person and the destination, e.g. "אגתה לתל יצחק". */
    rideLabel: "{{person}} ל{{place}}",
    blockersTitle: "לא ניתן להחליף",
    blockerSeats: "הנסיעה {{ride}} לא נכנסת לרכב {{car}} (מקומות/מטען)",
    blockerLuggage: "הנסיעה {{ride}} כוללת ציוד גדול, ולרכב {{car}} אין תא מטען גדול",
    blockerMaintenance: "לרכב {{car}} מתוכנן טיפול בזמן הנסיעה {{ride}}",
    blockerSeriesOtherDayBusy: "{{car}} תפוס ביום {{day}} {{time}} — אפשר להחליף רק את היום הזה",
    blockerPrivateCar: "רכב פרטי — רק הבעלים יכול/ה להחליף",
    blockerOverlap: "הנסיעה {{ride}} תתנגש בנסיעה שנשארת ב{{car}} ({{time}})",
    blockerShortTurnaround: "הנסיעה {{ride}} תהיה {{minutes}} דקות מהנסיעה של {{person}} ב{{car}} ({{time}}) — פחות מזמן ההמתנה הרגיל בין נסיעות",
    shortTurnaroundTitle: "תיאמתם? המרווח בין הנסיעות יהיה קצר מהרגיל. אישור ההחלפה מקבל אותו:",
    /** REQ §13.180: swap only from an hour on. */
    fromLabel: "מאיזו שעה להחליף?",
    fromWholeDay: "כל היום",
    fromTime: "מ־{{time}}",
    untilLabel: "עד איזו שעה?",
    untilEndOfDay: "סוף היום",
    untilTime: "עד {{time}}",
    stayingTitle: "יישארו ברכב שלהן (אין מספיק מקומות ברכב השני):",
    stayingConfirm: "שאר הנסיעות יוחלפו",
    blockerPast: "הנסיעה {{ride}} כבר עברה",
    blockerNotAllowedRide: "לא ניתן להחליף את הנסיעה {{ride}}",
    blockerNotAllowedGeneric: "לא ניתן להחליף את הרכבים האלה ביום זה",
    seriesQuestion: "הנסיעה היא חלק מבקשה רב-יומית",
    seriesWhole: "כל ימי הנסיעה ({{range}})",
    seriesDayOnly: "רק היום (הנסיעה תפוצל)",
    /** REQ §13.186: the "whole" mode pulls in other days' rides of both cars. */
    chainSummary: "ההחלפה כוללת {{rides}} נסיעות ב־{{days}} ימים. גם אלה יוחלפו:",
    blockerSwapTooLarge: "ההחלפה גדולה מדי ({{rides}} נסיעות ב־{{days}} ימים) — אפשר להחליף רק את היום הזה",
    blockerArchived: "{{ride}} בשבוע שכבר בארכיון — אפשר להחליף רק את היום הזה",
    /** SW2 (REQ item 213). */
    askedForCar: "ביקשו את הרכב הזה במיוחד: {{names}}. בדקת איתם?",
    noticeEndsAway: "שים/י לב: {{car}} מסיים/ת את היום ב{{place}}",
    successToast: "הרכבים הוחלפו",
    notifiedToast: "נשלחו {{count}} הודעות",
    heldToast: "{{count}} הודעות ממתינות — יישלחו עם ״שלח הצעות / עדכונים״",
  },
  /** REQ §13.111 (a): the large-trunk requirement waived by whoever places by hand ("allow_small_trunk"). */
  // REQ §13.191 (DR2): asked once after volunteering to drive.
  driverReminder: {
    askTitle: "להזכיר לך 30 דקות לפני היציאה?",
    askBody: "נשלח לך תזכורת לצאת בזמן לנסיעות שאת/ה נוהג/ת בהן בשביל אחרים. אפשר לשנות בכל עת בפרופיל.",
    askYes: "כן, להזכיר לי",
    askNo: "לא צריך",
  },
  // REQ §13.190: a member leaves less than the turnaround before the car's next ride.
  shortTurnaround: {
    confirmTitle: "הרכב צריך לחזור בזמן",
    confirmBody: "תיאמתם עם {{name}} שצריך לקחת את הרכב ב-{{at}}?",
    confirmAction: "כן, תיאמנו",
    unknownName: "מי שנוסע/ת אחריך",
    /** PR3 (owner 2026-11-15): the ride before mine ends less than the turnaround before I leave. */
    confirmTitleBefore: "הסידור צפוף",
    confirmBodyBefore: "סיכמת עם {{name}} שנוסע/ת לפניך? הרכב חוזר ב-{{at}}.",
    unknownNameBefore: "מי שנוסע/ת לפניך",
  },
  smallTrunk: {
    confirmTitle: "צריך תא מטען גדול",
    confirmBody: "הבקשה של {{name}} צריכה תא מטען גדול, ול{{car}} אין. לשבץ בכל זאת?",
    confirmBodyMany: "הבקשות של {{name}} צריכות תא מטען גדול, ול{{car}} אין. לשבץ בכל זאת?",
    // REQ §13.200: the second car need, a towing car (the one waiver covers both needs)
    towTitle: "צריך רכב גורר",
    bothTitle: "צריך תא מטען גדול ורכב גורר",
    towBody: "הבקשה של {{name}} צריכה רכב גורר, ו{{car}} אינו רכב גורר. לשבץ בכל זאת?",
    towBodyMany: "הבקשות של {{name}} צריכות רכב גורר, ו{{car}} אינו רכב גורר. לשבץ בכל זאת?",
    bothBody: "הבקשה של {{name}} צריכה תא מטען גדול ורכב גורר, ול{{car}} אין תא מטען גדול והוא אינו רכב גורר. לשבץ בכל זאת?",
    bothBodyMany: "הבקשות של {{name}} צריכות תא מטען גדול ורכב גורר, ול{{car}} אין תא מטען גדול והוא אינו רכב גורר. לשבץ בכל זאת?",
    towTakenBody: "הבקשה של {{name}} צריכה רכב גורר, ו{{car}} כבר גורר עבור {{other}}. לשבץ בכל זאת?",
    towWaivedLabel: "רכב גורר — ויתור",
    towLabel: "רכב גורר",
    towDropWarning: "אין וו גרירה ברכב, או שהוא כבר גורר — יידרש אישור",
    confirmAction: "לשבץ בכל זאת",
    unknownName: "הנוסע/ת",
    unknownCar: "רכב זה",
    waivedLabel: "ציוד רב — ויתור על תא מטען גדול",
    dropWarning: "אין תא מטען גדול ברכב — יידרש אישור",
  },
  // REQ §13.176: someone already on another ride (their own part of it) at that time - asked, never refused.
  overlapConfirm: {
    title: "הרכב בטיפול",
    body: "הרכב רשום לטיפול בזמן הזה. לשבץ בכל זאת?",
    /** R23U1 (owner-approved 2026-11-29): the period and its note. */
    bodyNoted: "הרכב רשום לטיפול {{hours}} ({{note}}). לשבץ בכל זאת?",
    bodyTimed: "הרכב רשום לטיפול {{hours}}. לשבץ בכל זאת?",
    confirm: "לשבץ בכל זאת",
    /** DB3-R part 3 (owner-approved 2026-12-04): a טיפול over booked rides. */
    ridesTitle: "יש ברכב נסיעות בזמן הזה",
    ridesBody: "ברכב יש נסיעות בזמן הזה: {{rides}}. להוסיף טיפול בכל זאת? הם יקבלו הודעה.",
    ridesConfirm: "להוסיף טיפול בכל זאת",
  },
  // DB3-R (REQ item 285, wordings owner-approved 2026-12-04): a שמירת זמן in the way of a ride.
  reservationQuestion: {
    title: "הרכב שמור בזמן הזה",
    titleNamed: "הרכב שמור בזמן הזה ל-{{names}}",
    bodyNoted: "שמירת זמן {{hours}} ({{note}}). לשבץ בכל זאת?",
    bodyTimed: "שמירת זמן {{hours}}. לשבץ בכל זאת?",
    bodyNamedNoted: "שמירת זמן {{hours}} ({{note}}).",
    bodyNamedTimed: "שמירת זמן {{hours}}.",
    told: "{{names}} יקבלו הודעה.",
    keep: "לשבץ בכל זאת — שמירת הזמן נשארת",
    shorten: "לקצר את שמירת הזמן — תישאר {{hours}}",
    remove: "להסיר את שמירת הזמן",
    cancelNamed: "לבטל את שמירת הזמן",
    join: "לצרף את {{names}} לנסיעה",
    back: "חזרה",
    /** A new empty שמירת זמן over rides. */
    overRidesTitle: "יש ברכב נסיעות בזמן הזה",
    overRidesBody: "בזמן הזה יש ברכב נסיעות: {{rides}}. לשמור את הזמן בכל זאת?",
    overRidesConfirm: "לשמור בכל זאת",
    /** The toast when the question could not be shown (no dialog host). */
    refused: "הרכב שמור בזמן הזה",
    /** "דנה ו-יוסי", "09:00–10:00 ו-12:30–13:00" (the approved wording's joiner). */
    andList: "{{init}} ו-{{last}}",
  },
  personBusy: {
    title: "כבר בנסיעה אחרת בשעות האלה",
    bodySelfRide: "יש לך כבר נסיעה בשעות האלה: {{ride}}. להמשיך בכל זאת?",
    bodyOtherRide: "{{name}} כבר בנסיעה בשעות האלה: {{ride}}. להמשיך בכל זאת?",
    bodySelf: "יש לך כבר בקשה או נסיעה בשעות האלה. להמשיך בכל זאת?",
    bodyOther: "ל{{name}} כבר יש בקשה או נסיעה בשעות האלה. להמשיך בכל זאת?",
    rideDriving: "נוהג/ת {{from}}–{{to}}",
    rideWith: "עם {{driver}} {{from}}–{{to}}",
    unknownName: "האדם שנבחר",
    confirm: "להמשיך בכל זאת",
  },
  /** REQ §13.179 (b): moving a ride that others ride on. */
  rideMoveAgreement: {
    title: "דיברת עם {{names}} על השינוי?",
    body: "השינוי מזיז גם את השעות של {{names}} בנסיעה. הם יקבלו הודעה עם השעות החדשות.",
    confirm: "כן, סיכמנו",
    othersFallback: "שאר הנוסעים",
  },
  ...heMember,
  ...heCarTasks,
  ...hePlanning,
  ...heCarChecklist,
  ...heCarGuides,
  ...heCarsOverview,
  ...heAdmin,
  ...heSadran,
  ...heLegal,
  ridePublicDetails: {
    passengers: "נוסעים: {{summary}}",
    unnamedAdult: "מבוגר/ת 1",
    unnamedAdults: "{{count}} מבוגרים/ות",
    unnamedChild: "ילד/ה 1",
    unnamedChildren: "{{count}} ילדים/ות",
    joinPassengers: "{{names}} ו{{last}}",
    /** REQ §13.178: a one-way rider on a ride that carries both directions ("נגה (הלוך)"). */
    legMark: "{{name}} ({{leg}})",
    /** RP1 (owner 2026-11-20): when someone rides one way only, the ride's people as two lines, one per leg. */
    legOutLine: "הלוך: {{names}}",
    legReturnLine: "חזור: {{names}}",
    label: "מידע נוסף לכולם",
    help: "המידע יוצג לכל מי שצופה בנסיעה. אפשר לעדכן אותו כבעלי הנסיעה או כסדרן/ית.",
    saved: "המידע לנסיעה עודכן",
    save: "שמירת המידע לכולם",
    /** Owner 2026-11-16: on the ride sheet, when there are no notes yet. */
    add: "הוספת מידע לכולם",
    editAria: "עריכת המידע לכולם",
    companions: "נוסעים נוספים: {{names}}",
    /** RP1 (owner 2026-11-21): the ride's one people line, everyone on it (the driver too). */
    peopleLine: "נוסעים: {{names}}",
    invalidDescription: "אפשר להוסיף עד 1,000 תווים לתיאור הנסיעה",
    invalidGuestNames: "יש להזין שם בכל שורה, עד 100 תווים לשם ועד 20 שמות",
    invalidCompanions: "יש לבחור נוסעים מאושרים מהמחלקה, בלי לבחור את עצמך או את אותו אדם פעמיים",
    namesExceedSeats: "מספר הנוסעים צריך לכלול אותך ואת כל הנוסעים ששמם נוסף",
    invalidQuickReservation: "אפשר להוסיף נסיעה שממתינה לנהג/ת רק לסידור הפעיל של המחלקה שלך",
  },
  /** One-line route for notifications/WhatsApp copy (REQ §13.93) — mirrors the seeded `text_fragments` `route.*` rows used by SQL `route_label()`. */
  route: {
    to: "ל{{destination}}",
    fromTo: "מ{{origin}} ל{{destination}}",
    via: "מ{{origin}} דרך {{stops}} ל{{destination}}",
    toVia: "דרך {{stops}} ל{{destination}}",
    /** Ride card line (board + siddur): the stops by name instead of a count (owner 2026-10-05). */
    viaStops: "דרך: {{stops}}",
    viaStopsReturn: "חזרה דרך: {{stops}}",
  },
  rideCoordination: {
    cancelHelp: "הבקשה שלך תבוטל. אם נהגת עבור נוסעים נוספים, הנסיעה שלהם תישאר בסידור ותסומן כחסרת נהג/ת עד שמישהו יתנדב. ביטול של נוסע/ת אינו מבטל את נסיעת האחרים.",
    passengerTo: "{{name}} ל{{destination}}",
    passengerFrom: "{{name}} מ{{destination}}",
    /** R5U2: the car's real path on a pickup/chauffeur ride ("נבו → חדרה → נבו"). */
    carPath: "מסלול: {{path}}",
    chauffeurLabel: "{{driver}} מסיע את {{passengers}}",
    /** Needs-driver wordings (R2B23): no driver yet, so never a "_____" placeholder. */
    chauffeurLabelNeedsDriver: "נדרש/ת נהג/ת להסיע את {{passengers}}",
    chauffeurDropoffNeedsDriver: "נדרש/ת נהג/ת להסיע את {{name}} ל{{place}} ולחזור",
    chauffeurPickupNeedsDriver: "נדרש/ת נהג/ת לאסוף את {{name}} מ{{place}} (הנסיעה מתחילה ב-{{time}})",
    /** REQUIREMENTS §13.93 "Display": a chauffeur ride's single drop-off leg. */
    chauffeurDropoff: "{{driver}} מסיע/ה את {{name}} ל{{place}} וחוזר/ת",
    /** REQUIREMENTS §13.93 "Display": a chauffeur ride's single pickup leg — `{{time}}` is when the car starts out, not the pickup time. */
    chauffeurPickup: "{{driver}} אוסף/ת את {{name}} מ{{place}} (הנסיעה מתחילה ב-{{time}})",
    /** REQUIREMENTS §13.93 "Display": a הקפצה relay pair's out-leg — the car is left for a later trip to take on. Fallback when the partner ride isn't known yet. */
    relayLeave: "משאיר/ה את הרכב ב{{place}}",
    /** REQUIREMENTS §13.93 "Display": same out-leg, naming the partner who picks the car up and when (`v_board_rides.relay_partner`). */
    relayLeaveFor: "משאיר/ה את הרכב ב{{place}} ל{{name}} ({{time}})",
    /** REQUIREMENTS §13.93 "Display": a הקפצה relay pair's return/pickup leg — the car is picked up from where it was left. Fallback when the partner ride isn't known yet. */
    relayWait: "הרכב מחכה ב{{place}}",
    /** R2U5: the same card names its route when no partner is known. */
    relayWaitRoute: "הרכב מחכה ב{{place}} · חזרה ל{{destination}}",
    /** REQUIREMENTS §13.93 "Display": same return leg, naming the partner who left the car there and when they bring it (`v_board_rides.relay_partner`). */
    relayWaitFrom: "הרכב מחכה לך ב{{place}} — {{name}} מביא/ה אותו ב-{{time}}",
    /** REQUIREMENTS §13.93 "Display": a plain הלוך בלבד leg — the car stays at the destination with nobody designated to bring it back. */
    oneWayParked: "{{name}} ל{{place}} (הרכב נשאר שם)",
    missingDriver: "חסר/ה נהג/ת",
    volunteer: "אני אנהג בנסיעה הזו",
    volunteerHelp: "ההתנדבות כוללת את הסעת הנוסעים והחזרת הרכב, לפי השעות המוצגות.",
    volunteered: "שובצת כנהג/ת הנסיעה",
    /** REQ §13.174: the volunteer driver steps down; another member takes the wheel from them. */
    youVolunteered: "התנדבת לנהוג בנסיעה הזו",
    stepDown: "אני לא יכול/ה לנהוג",
    stepDownTitle: "לוותר על הנהיגה?",
    stepDownBody: "הנסיעה תישאר בלי נהג/ת. בטוח/ה?",
    stepDownConfirm: "כן, אני לא נוהג/ת",
    steppedDown: "ויתרת על הנהיגה — הנסיעה מחפשת נהג/ת",
    volunteerDrives: "{{name}} התנדב/ה לנהוג בנסיעה הזו",
    takeOver: "אני אנהג",
    takeOverTitle: "{{name}} כבר התנדב/ה לנהוג. לקחת ממנו/ה?",
    takeOverBody: "{{name}} יקבל/תקבל הודעה שאינו/ה צריך/ה לנהוג.",
    takeOverConfirm: "כן, אני אנהג",
    tookOver: "את/ה נוהג/ת עכשיו בנסיעה הזו",
    // R13M5: a passenger whose driver cancelled, on the held ride's /my card
    findOtherRide: "נסיעה אחרת",
    noOtherRide: "אין כרגע נסיעה קרובה עם מקום פנוי. נשארת ברשימת ההמתנה.",
    noLongerMissing: "הנסיעה כבר שובצה לנהג/ת או השתנתה. יש לרענן את הסידור.",
    driverBusy: "כבר שובצת לנהיגה בנסיעה אחרת בשעות האלה.",
    /** REQ §13.170 (R17B1): the person being driven cannot drive their own הקפצה. */
    ownDropoffDriver: "זו הקפצה שלך — מישהו אחר צריך לנהוג בה.",
    past: "לא ניתן לשנות נסיעה שכבר הסתיימה.",
    invalidPreferredCar: "יש לבחור רכב שיתופי פעיל מהמחלקה שלך, או להסיר את העדפת הרכב.",
    awaitingConsent: "נדרש אישור מכל המשתתפים לפני החלת השינוי.",
    tightSchedule: "לוח זמנים צפוף",
    combinedWindow: "שעות הנסיעה המשולבת",
    combinedConsent: "השינוי יוחל רק אחרי אישור הנהג/ת וכל הנוסעים המושפעים ממנו.",
    combinedSummary: "נסיעה משולבת: {{driver}} מסיע/ה את {{passenger}} ל{{destination}}, ברכב {{car}}, בשעות ⁦{{start}}–{{end}}⁩.",
    combinedSummaryReturn: "נסיעה משולבת: {{driver}} אוסף/ת את {{passenger}} מ{{destination}}, ברכב {{car}}, בשעות ⁦{{start}}–{{end}}⁩.",
    driverWanted: "נהג/ת שעוד לא נמצא/ה",
    /** R4U7: a merge into a ride still needing a driver names no driver. */
    combinedSummaryNoDriver: "נסיעה משולבת: הנסיעה עוד מחפשת נהג/ת. {{passenger}} מצטרף/ת לנסיעה ל{{destination}}, ברכב {{car}}, בשעות ⁦{{start}}–{{end}}⁩.",
    combinedSummaryReturnNoDriver: "נסיעה משולבת: הנסיעה עוד מחפשת נהג/ת. {{passenger}} נאסף/ת מ{{destination}}, ברכב {{car}}, בשעות ⁦{{start}}–{{end}}⁩.",
    separateDestinations: "יעדים לפי בקשה",
    /** REQ §13.93/SOLVER §3.15: the `origin` proposal's one-line summary (composer + `/p/:token`). */
    originChangeSummary: "יציאה מ{{to}} במקום מ{{from}}, ברכב {{car}}",
  },
  deviations: {
    title: "כל השינויים מהבקשות המקוריות",
    noName: "חבר/ה",
  },
  rideEditing: {
    edit: "שינוי הרכב והשעות",
    saved: "הנסיעה עודכנה",
    /** REQ §13.129 (a): a private car's owner moves someone's ride onto their own car — verification notice. */
    ownCarMoveTitle: "להעביר את הנסיעה של {{name}} לרכב שלך?",
    ownCarMoveBody: "{{name}} ינהג/תנהג ברכב {{car}}. כל מי שבנסיעה יקבל/תקבל הודעה.",
    // R20B13 (owner 2026-11-14): a ride with no driver moves to the private car and still waits for one.
    ownCarMoveBodyNoDriver: "הנסיעה תעבור לרכב {{car}} ועדיין תחכה לנהג/ת. כל מי שבנסיעה יקבל/תקבל הודעה.",
    ownCarMoveConfirm: "העברה לרכב שלי",
    collisionTitle: "כבר קיימת נסיעה בזמן הזה",
    /** REQ §13.175 (d): my ride dragged onto someone's pickup / drop-off - take them along. */
    mergeTitle: "לצרף את {{name}} לנסיעה שלך?",
    /** CM1 phase 2 (REQ item 260 b): two of my rides, one after the other, become one (wording to approve). */
    chainTitle: "לחבר את שתי הנסיעות שלך לנסיעה אחת?",
    /** CM1 phase 4 (REQ item 260 d): offered after a move lands next to another ride of mine. */
    chainNotNow: "לא עכשיו",
    mergeConfirm: "לצרף",
    mergeDone: "{{name}} צורף/ה לנסיעה שלך",
    mergeTalkedTitle: "דיברת עם {{names}} על השינוי?",
    mergeTalkedBody: "השינוי יחול מיד, ו{{names}} יקבלו הודעה.",
    mergeTalkedYes: "כן, כבר סיכמנו",
    /** REQ §13.175 (g): large luggage on my car without a large trunk. */
    mergeLuggageBody: "ל{{name}} יש ציוד רב, והנסיעה צריכה תא מטען גדול — ולרכב שלך אין.",
    /** REQ §13.200: the same step for a towing request (the merge preview's `needs`). */
    mergeTowBody: "{{name}} צריך/ה רכב גורר — והרכב שלך אינו רכב גורר, או שכבר גורר עבור מישהו אחר.",
    mergeBothBody: "ל{{name}} יש ציוד רב וצריך/ה רכב גורר — ולרכב שלך אין תא מטען גדול והוא אינו רכב גורר.",
    mergeLuggageAware: "אני מודע/ת",
    /** REQ §13.203: the car is taken — another free car, or (only after talking) asking the drivers in the way to make room. */
    makeRoom: {
      titleRequest: "אין רכב פנוי בשעות האלה",
      freeCar: "להעביר לרכב {{car}} (פנוי)",
      /** R24B3: the new hours, on the car the ride is already on (wording to approve). */
      keepCar: "להשאיר ברכב {{car}} בשעות החדשות",
      carChoice: "רכב {{car}}",
      party: "{{name}} · {{time}}",
      returnEarlier: "תחזור/י ב־{{time}} ({{minutes}} דק׳ מוקדם יותר)",
      leaveLater: "תצא/י ב־{{time}} ({{minutes}} דק׳ מאוחר יותר)",
      giveUp: "תוותר/י על הנסיעה",
      whatsapp: "וואטסאפ ל{{name}}",
      whatsappText: "היי {{name}}, לגבי הנסיעה שלך ביום {{day}} {{time}} — אפשר לדבר רגע?",
      explain: "אפשר לבקש מ{{names}} לפנות מקום רק אחרי שדיברתם. תישלח הודעה עם כפתור אישור; עד שיאשרו, שום דבר לא משתנה.",
      send: "דיברתי עם {{names}} — שליחה לאישור",
      notAskable: "אי אפשר לבקש לפנות את הרכב בשעות האלה (נסיעה עם נוסעים נוספים, שמירת זמן או תחזוקה). אפשר לפנות לסדרן/ית.",
      waitlistNote: "בינתיים הבקשה נשארת ברשימת ההמתנה.",
      loading: "בודק מי בדרך…",
    },
    requested: "הבקשה נשלחה. נעדכן אותך כשיענו.",
    pending: "ממתין לאישור פינוי הזמן",
    cancelRequest: "ביטול הבקשה לפינוי זמן",
    answerTitle: "בקשה לפינוי זמן הנסיעה",
    answerBody: "{{name}} מבקש/ת, כפי שסיכמתם, לבטל את נסיעתך ({{mine}}) כדי לפנות את הרכב לנסיעה שלו/ה ({{time}}). השינוי נבדק מחדש ברגע האישור.",
    answerEndBody: "{{name}} מבקש/ת, כפי שסיכמתם, שתחזור/י ב־{{newTime}} במקום {{oldTime}} ({{day}}), כדי לפנות את הרכב לנסיעה שלו/ה ({{time}}).",
    answerStartBody: "{{name}} מבקש/ת, כפי שסיכמתם, שתצא/י ב־{{newTime}} במקום {{oldTime}} ({{day}}), כדי לפנות את הרכב לנסיעה שלו/ה ({{time}}).",
    acceptEnd: "לקצר ב־{{minutes}} דק׳ (חזרה ב־{{newTime}})",
    acceptStart: "לצאת ב־{{newTime}} ({{minutes}} דק׳ מאוחר יותר)",
    accept: "אישור ביטול הנסיעה שלי",
    decline: "שמירת הנסיעה שלי",
    answered: "התשובה נשמרה",
    unavailable: "הרכב אינו זמין בזמן הזה או שאין מספיק מקומות",
    overlap: "הרכב תפוס בזמן הזה — יש נסיעה אחרת שחופפת",
    turnaround: "אין מספיק זמן בין הנסיעות ברכב הזה (זמן ההמתנה בין נסיעות)",
    maintenance: "הרכב בתחזוקה בזמן הזה",
    seats: "אין מספיק מקומות ברכב הזה",
    privateCar: "זה רכב פרטי — רק הבעלים שלו יכולים להזמין אותו",
    carNotAvailable: "הרכב אינו פעיל או אינו זמין",
    wrongDay: "אפשר להזיז נסיעה רק בתוך היום המקורי",
    invalidTime: "יש לבחור שעת סיום מאוחרת משעת ההתחלה",
    needsCoordinator: "הנסיעה כוללת נוסעים נוספים או החלפת רכב. יש לפנות לסדרן/ית לתיאום השינוי.",
    noConflict: "הזמן כבר התפנה. סגרו את ההודעה ונסו לשמור שוב.",
    noLongerPending: "הבקשה הזו כבר טופלה. רעננו את הסידור.",
    /** REQ §13.203 (c): the push's link leads to a request that was already answered or withdrawn. */
    linkSettled: "הבקשה לפינוי זמן כבר נענתה או בוטלה.",
    archived: "השבוע הועבר לארכיון ולא ניתן לשנות אותו.",
    alreadyPending: "כבר יש שינוי שממתין לטיפול בנסיעה הזו. יש לטפל בו לפני שינוי נוסף.",
    pendingPublish: "יש בקשות לפינוי זמן שעדיין ממתינות לתשובה. יש לטפל בהן לפני הפרסום.",
  },
  whatsappDialog: {
    close: "סגירת ההודעה",
    title: "שליחת הודעה בוואטסאפ",
    recipient: "הודעה אל {{name}}",
    copy: "העתקת ההודעה",
    copied: "ההודעה הועתקה",
    handoff: "פתיחה בוואטסאפ",
    help: "אפשר לערוך או להעתיק כאן את ההודעה. לאחר הפתיחה בוואטסאפ ניתן לחזור למסך הזה עם כפתור החזרה.",
  },
  publishScores: {
    invalid: "לא ניתן לחשב את הציונים. בדקו שקיימת מדיניות תקינה ולכל הבקשות יש שעות ופרטים מלאים.",
    title: "השוואת הסידור לפרופילי המדיניות",
    help: "בכל פרסום נבדק השיבוץ הסופי מול כל פרופילי המדיניות. נשמר הניקוד של הבקשות ששובצו מתוך כלל הניקוד שהתבקש, כולל השינויים הידניים.",
    policy: "פרופיל מדיניות",
    coverage: "שיעור הניקוד ששובץ",
    noPriority: "ללא ניקוד",
    profile: "חבר/ה",
    served: "בקשות ששובצו",
    priority: "ניקוד ששובץ / ניקוד כולל",
    calculating: "חישוב ציונים ופרסום…",
  },
  app: {
    name: "סידור רכב — נבו",
    nameForDepartment: "סידור רכב — {{department}}",
    tagline: "תיאום הרכבים המשותפים של הקיבוץ, במקום אחד",
  },
  nav: {
    /** Owner 2026-10-16: the computer-width side nav folds to an icon rail. */
    collapse: "צמצום התפריט",
    expand: "הרחבת התפריט",
    siddur: "הסידור",
    myRequests: "הבקשות שלי",
    inbox: "הודעות",
    profile: "פרופיל",
    sadran: "סדרן",
    admin: "ניהול מערכת",
  },
  screen: {
    signin: { title: "התחברות" },
    pending: { title: "ממתין לאישור" },
    onboarding: { title: "ברוכים הבאים" },
    home: { title: "השבוע שלי" },
    request: {
      new: "בקשה חדשה",
      edit: "עריכת בקשה",
      detail: "פרטי הבקשה",
    },
    siddur: { title: "הסידור" },
    ride: { detail: "פרטי הנסיעה" },
    proposal: {
      title: "הצעה מהסדרן/ית",
      compose: "הצעה חדשה",
    },
    inbox: { title: "הודעות" },
    profile: { title: "פרופיל" },
    sadran: {
      home: "סדרן",
      dashboard: "סידור השבוע",
    },
    board: { title: "לוח הסידור" },
    proposals: { title: "הצעות" },
    claims: { title: "רכב שהתפנה" },
    publish: { title: "פרסום הסידור" },
    log: { title: "יומן שינויים" },
    admin: {
      home: "ניהול מערכת",
      departments: "מחלקות",
      members: "חברים",
      roster: "סבב סדרנים",
      cars: "רכבים",
      maintenance: "חסימות לטיפול",
      destinations: "יעדים",
      rideTypes: "סוגי נסיעה",
      policies: "מדיניות עדיפויות",
      templates: "תבניות הודעות",
      settings: "הגדרות",
      issues: "תקלות ברכבים",
    },
  },
  action: {
    signinGoogle: "התחברות עם Google",
    signInEmail: "התחברות",
    useDifferentAccount: "התחברות עם חשבון אחר",
    installedAlready: "כבר הוספתי",
    checkAgain: "בדוק שוב",
    firstRequest: "לבקשה הראשונה",
    enablePush: "אפשר התראות",
    newRequest: "בקשה חדשה",
    submitRequest: "הגש/י בקשה",
    submitWaitlist: "היכנס/י לרשימת המתנה",
    enterWaitingList: "הצטרפות לרשימת המתנה",
    saveRequest: "שמור/י שינויים",
    withdrawRequest: "הסר בקשה",
    cancelRide: "בטל נסיעה",
    askToJoin: "בקש/י להצטרף",
    reportIssue: "דווח/י על תקלה ברכב",
    acceptProposal: "מקבל/ת את ההצעה",
    declineProposal: "לא מתאים לי",
    understood: "הבנתי",
    foundExternal: "מצאתי פתרון אחר",
    markAllRead: "סמן הכול כנקרא",
    registerTempCar: "רשום רכב",
    addOwnRide: "הוסף נסיעה",
    signOut: "התנתקות",
    closeWindow: "סגור חלון עכשיו",
    openBoard: "פתח לוח",
    publish: "פרסם…",
    undo: "בטל",
    autoSolveRemaining: "השלם אוטומטית",
    apply: "החל",
    propose: "הצע",
    markExternal: "סמן כפתרון חיצוני",
    deny: "דחה",
    pin: "נעל",
    unpin: "בטל נעילה",
    boost: "העדפה ידנית",
    splitLegs: "פצל הלוך/חזור",
    openWhatsApp: "פתח בוואטסאפ",
    recordAnswer: "רשום תשובה ידנית",
    leaveFree: "אף אחד — השאר פנוי",
    publishAndNotify: "פרסם ושלח הודעות",
    copyGroupSummary: "העתק סיכום לוואטסאפ של הקבוצה",
    import: "ייבא",
    approve: "אשר",
    reject: "דחה",
    loadPreset: "טען מתבנית",
    addConfig: "הוסף תצורה",
    addBlock: "חסימה חדשה",
    mergeInto: "מזג לתוך…",
    createDestination: "צור יעד חדש",
    testLastWeek: "בדיקה על השבוע שעבר",
    saveAsVersion: "שמור כגרסה {{n}}",
    activateForDept: "הפוך לפעילה במחלקה…",
    restoreDefault: "שחזר ברירת מחדל",
    moveToMaintenance: "העבר לטיפול",
  },
  field: {
    email: "אימייל",
    password: "סיסמה",
    phone: "טלפון",
    fullName: "שם",
    destination: "לאן?",
    destinationFrom: "מאיפה?",
    destinationFreeText: "יעד חופשי",
    /** A place picker's label for the department's home place, so it is never mistaken for a similar name (owner 2026-11-19). */
    homePlace: "{{name}} (בית)",
    /** Origin field label (REQ §13.93) — opened when the member taps the "מ..." line above the destination. */
    origin: "נקודת יציאה",
    rideType: "סוג נסיעה",
    day: "יום",
    depart: "יציאה",
    return: "חזרה",
    roundTrip: "הלוך ושוב",
    oneWay: "כיוון אחד",
    oneWayTo: "לשם",
    oneWayFrom: "חזרה",
    carAtDestination: "הרכב נשאר איתי ביעד",
    adults: "מבוגרים (כולל נהג/ת)",
    childSeats: "ילדים במושב בטיחות",
    boosters: "ילדים בבוסטר",
    companions: "חברים שנוסעים איתך",
    children: "ילדים שנוסעים איתך",
    luggage: "מטען גדול",
    flexDepart: "גמישות ביציאה",
    flexReturn: "גמישות בחזרה",
    notes: "הערות לעיני הסדרן בלבד",
    repeatWeekly: "חוזר כל שבוע",
  },
  flex: {
    earlier: "מוקדם יותר",
    later: "מאוחר יותר",
    "0": "0",
    "15": "¼ שעה",
    "30": "½ שעה",
    "60": "שעה",
    "120": "שעתיים",
    anyTime: "כל היום",
  },
  home: {
    rideTo: "נסיעה ל{{destination}}",
    rideFrom: "נסיעה מ{{destination}}",
    joiningTo: "מצטרף/ת {{name}} ל{{destination}}",
    joiningFrom: "מצטרף/ת {{name}} מ{{destination}}",
    greeting: "שלום, {{name}}",
    nextAction: "מחכה לתשובה שלך",
    myRides: "הנסיעות שלי",
    collapsedCount: "({{count}})",
    unplaced: "בקשות שעדיין לא שובצו",
    unservedRequests: "בקשות שלא שובצו",
    emptyUnserved: "כל הבקשות שלך שובצו 🎉",
    emptyRequestsOpen: "עוד אין לך בקשות לשבוע {{weekLabel}}.",
    emptyRequestsPublished:
      "לא הגשת בקשות לשבוע הזה. אפשר להגיש בקשה חדשה — אם יש רכב פנוי היא תאושר מיד.",
  },
  auth: {
    devSectionTitle: "כניסת פיתוח (dev בלבד)",
    /** One-click sign-in as each seeded demo user (dev builds only). */
    devSignInAs: "כניסה בתור {{name}}",
    devUsers: { admin: "אדמין", sadran: "סדרן", member1: "חבר ראשון", member2: "חברה שנייה" },
    devDepartment: "מחלקה לכניסה",
    devNevo: "נבו",
    devHint:
      "משתמשי דמו: admin@nevo.local · sadran@nevo.local · member1@nevo.local · member2@nevo.local — סיסמה לכולם: nevo-demo-1234",
  },
  pending: {
    body: "הבקשה שלך לגישה נשלחה למנהל/ת. ברגע שתאושר תוכל/י להיכנס — בדקו שוב מאוחר יותר או פנו לסדרן/ית.",
    signedInAs: "נכנסת עם:",
  },
  onboarding: {
    stepDetails: "פרטים",
    stepNotifications: "התראות",
    stepDone: "סיום",
    phoneHint: "המספר משמש את הסדרן/ית לשליחת הצעות בוואטסאפ",
    phoneInvalid: "מספר טלפון לא תקין",
    pushDeniedHint: "אפשר להפעיל אחר כך בפרופיל",
    doneBody: "הכול מוכן. השבוע הבא פתוח לבקשות עד יום רביעי 12:00.",
  },
  deviceSetup: {
    installTitle: "סידור הרכב במסך הבית",
    installBody: "גישה מהירה לאפליקציה ישירות ממסך הבית.",
    install: "הוספה למסך הבית",
    pushTitle: "להישאר מעודכנים",
    pushBody: "קבלו התראה על שיבוצים, הצעות ושינויים בסידור גם כשהאפליקציה סגורה.",
    pushDenied: "ההתראות חסומות בדפדפן. אפשר לאפשר אותן בהגדרות האתר בדפדפן ולחזור לכאן.",
    later: "אחר כך",
  },
  installHint: {
    ios: 'באייפון, התראות עובדות רק אחרי הוספה למסך הבית: לחצו על שיתוף ← "הוסף למסך הבית", ואז פתחו את האפליקציה משם.',
    android: 'באנדרואיד: פתחו את תפריט הדפדפן ובחרו "הוספה למסך הבית".',
    desktop: "אפשר להתקין את האפליקציה מתפריט הדפדפן (סמל ההתקנה בשורת הכתובת).",
  },
  errorState: {
    title: "משהו השתבש. הנתונים שלך שמורים.",
    refresh: "רענן",
  },
  weekStrip: {
    today: "היום",
  },
  proposal: {
    type: {
      shift: "הזזת שעות",
      merge: "איחוד נסיעות",
      deny: "דחייה",
      external: "פתרון חיצוני",
      /** REQ §13.93/SOLVER §3.15: the `changeOrigin` suggestion -- "car free at a different place". */
      origin: "יציאה ממקום אחר",
      /** REQ §13.112 a: the member's own plan B ("אין רכב — הקפצה ל…"). */
      alternative: "תוכנית ב׳",
    },
    optOutFreed: "אל תציעו לי מקומות שמתפנים השבוע",
    recorded: {
      accepted: "אישר/ה",
      declined: "דחה/תה",
    },
    /** `OpenProposalButton` — Home's next-action card and "my requests"' proposed-status row. */
    open: "פתח/י את ההצעה",
    /** Shown when the member's `proposal_received` notification can no longer be found; the button then routes to the inbox instead of `/p/:token`. */
    openFallback: "ההצעה נמצאת בתיבת ההודעות",
  },
  board: {
    unmet: "לא שובצו",
    conflicts: "התנגשות",
    policy: "מדיניות",
    policyChanged: "המדיניות שונתה — הרץ שוב",
    pendingConsent: "ממתין להסכמה",
    willUpdateOnPublish: "יעודכן בפרסום",
    /** Vertical-board redesign (UX_FLOWS.md §20): shared by the Sadran board and the member siddur grid, so kept here rather than under `sadranBoard.*`. */
    showEarlyHours: "הצג שעות מוקדמות",
    hideEarlyHours: "הסתר שעות מוקדמות",
    earlyMarkerTitle: "⁦{{start}}–{{end}}⁩ (לפני טווח התצוגה)",
  },
  admin: {
    members: {
      pending: "ממתינים לאישור",
      import: "ייבוא",
    },
  },
  cars: {
    seatConfigs: "תצורות מושבים",
    quickCheck: "בדיקה מהירה",
  },
  destinations: {
    freeTextQueue: "טקסט חופשי לסיווג",
    ptScore: {
      "0": "אין",
      "1": "חלש מאוד",
      "2": "חלש",
      "3": "סביר",
      "4": "טוב",
      "5": "מצוין",
    },
  },
  policy: {
    weight: "משקל",
  },
  status: {
    draft: "טיוטה",
    submitted: "נשלחה",
    assigned: "שובצה",
    merged: "משולבת",
    proposed: "הצעה ממתינה",
    waitlisted: "ברשימת המתנה",
    denied: "לא שובצה",
    external: "פתרון חיצוני",
    withdrawn: "הוסרה",
    cancelled: "בוטלה",
  },
  flag: {
    late: "מאוחרת",
    changed: "שונתה",
  },
  ride: {
    pinned: "נעולה",
    conflict: "התנגשות",
    driver: "נהג/ת",
    chauffeur: "הסעה · מסיע/ה",
    /** Multi-day request leg marker (REQ §13.77, UX_FLOWS.md §3.5/§4.2), `tv()`. */
    seriesDay: "יום {{index}}/{{count}}",
  },
  // `ride_status` enum labels (StatusBadge kind: 'ride'); distinct from the
  // pin/conflict UI flags above, which overlay board blocks regardless of
  // the underlying ride_status value.
  rideStatus: {
    draft: "טיוטה",
    confirmed: "מאושרת",
    flagged: "מסומנת",
    cancelled: "בוטלה",
  },
  // `requests.status_reason` UPPER_SNAKE codes written by DB-native paths
  // (submit_request, try_auto_approve, cancel_ride, resolve_freed_offer, …
  // DATA_MODEL.md §3.6, §3.8 note 3) that have no TS caller to render Hebrew
  // via src/solver/reasons.ts. Grepped from supabase/migrations/*.sql; see
  // `STATUS_REASON_CODES` above. `satisfies` makes an added code with no
  // label fail typecheck.
  statusReason: {
    DUPLICATE_OVERLAP: "חופפת לנסיעה או לבקשה אחרת שלך",
    DUPLICATE_WITHDRAWN: "הסדרן/ית משך/ה את הבקשה ככפילות",
    ASK_TO_JOIN_TEMP_CAR: "בקשה להצטרף לנסיעה ברכב פרטי",
    AUTO_APPROVED: "אושרה אוטומטית — היה רכב פנוי",
    AUTO_APPROVED_FREE_CAR: "אושרה אוטומטית — הרכב היה פנוי",
    // REQ §13.183: dragged from the waiting list onto a car (or given a private car by its owner).
    MEMBER_PLACED: "שובצה ברכב מרשימת ההמתנה",
    CANCELLED_BY_MEMBER: "בוטלה על ידך",
    // REQ §13.162: the Sadran closed the request (the ride is no longer needed) / took that back.
    CLOSED_BY_SADRAN: "נסגרה על ידי הסדרן/ית — הנסיעה כבר לא רלוונטית",
    CLOSE_UNDONE: "הסגירה בוטלה — הבקשה חזרה לרשימת ההמתנה",
    DENIED_BY_SADRAN: "לא נמצא רכב מתאים",
    DRIVER_CLAIMED: "שובצת לנסיעה — נהג/ת התנדב/ה",
    EXTERNAL: "נבחר פתרון חיצוני",
    FREED_SLOT_APPROVED: "שובצת לרכב שהתפנה",
    FREED_SLOT_AUTO: "שובצת אוטומטית לרכב שהתפנה",
    NO_HOME_LOCATION: "לא הוגדר מיקום בית למחלקה",
    PROPOSAL_APPLIED: "יושמה הצעה של הסדרן/ית",
    PROPOSAL_APPLIED_PENDING_ASSIGNMENT: "ההצעה אושרה, ממתין לשיבוץ רכב",
    RIDE_CANCELLED: "הנסיעה בוטלה",
    SADRAN_ASSIGNED: "שובצה על ידי הסדרן/ית",
    SADRAN_EDIT: "עודכנה על ידי הסדרן/ית",
    SADRAN_MANUAL: "שובצה ידנית על ידי הסדרן/ית",
    // R20B2: the Sadran took the member off the wheel of a merged ride; the ride went on without this request.
    SADRAN_REMOVED_DRIVER: "הסדרן/ית הוריד/ה אותך מהנהיגה, והבקשה בוטלה. הנסיעה עצמה המשיכה",
    SADRAN_UNASSIGNED: "השיבוץ הוסר על ידי הסדרן/ית — מחכה לשיבוץ מחדש",
    SERIES_CAR_UNAVAILABLE: "לא נמצא רכב פנוי לכל ימי ההזמנה הרב-יומית",
    SERIES_PLACED: "שובצה כחלק מהזמנה רב-יומית",
    UNMET_NEEDS_DRIVER: "הרכב שובץ, אך חסר/ה נהג/ת מתנדב/ת. תקבל/י הודעה כשיימצא נהג/ת.",
    UNSAFE_ISSUE: "הרכב הוצא משימוש עקב תקלה",
    // R13B12: the driver cancelled and a guest who drives took the ride over.
    GUEST_NOW_DRIVES: "הנהג/ת ביטל/ה, והנסיעה נשארה — עם נהג/ת מבין הנוסעים",
    // R20 Q2: the member whose ride this request had joined changed their hours, and they no longer fit this request.
    HOST_EDITED: "הנסיעה שצורפת אליה השתנתה ולא מתאימה עוד לבקשה שלך. הבקשה ממתינה לשיבוץ מחדש",
    SERIES_SHORTENED: "ההזמנה קוצרה לפי הצעת הסדרן — היום הזה לא נכלל",
    WAITLISTED_CONTESTED: "כמה חברים/ות מבקשים/ות רכב בשעות חופפות. אפשר לסמן ביניכם/ן מי נוסע/ת.",
    WAITLISTED_NOT_CHOSEN: "הפעם נוסע/ת חבר/ה אחר/ת. הבקשה נשארת ברשימת ההמתנה.",
    WAITLISTED_NO_CAR: "כל הרכבים תפוסים בשעות אלה. אם יתפנה רכב תקבל/י הודעה.",
    // R13B17: the current cause of a WAITLISTED_NO_CAR wait (`waitlist_cause()`), shown instead of the generic text.
    WAITLISTED_LARGE_TRUNK_BUSY: "הרכבים עם תא מטען גדול תפוסים בשעות אלה. אם יתפנה רכב כזה תקבל/י הודעה.",
    WAITLISTED_CHILD_SEAT_CARS_BUSY: "הרכבים עם מושבי ילדים מתאימים תפוסים בשעות אלה. אם יתפנה רכב כזה תקבל/י הודעה.",
    WAITLISTED_SEAT_CARS_BUSY: "הרכבים עם מספיק מקומות לכל הנוסעים תפוסים בשעות אלה. אם יתפנה רכב כזה תקבל/י הודעה.",
    WAITLISTED_NOT_AT_ORIGIN: "אין רכב פנוי שנמצא בנקודת היציאה שלך בשעות אלה. אם יתפנה רכב תקבל/י הודעה.",
    WAITLISTED_NO_FITTING_CAR: "אין במחלקה רכב שמתאים לבקשה (מקומות ישיבה או תא מטען). כדאי לפנות לסדרן/ית.",
    WAITLISTED_ONE_WAY: "נסיעה בכיוון אחד ממתינה לשיבוץ ידני",
    WAITLISTED_PUBLISHED_DAY: "היום הזה כבר פורסם. הבקשה ממתינה לרכב שיתפנה.",
    WAITLISTED_SERIES_NO_CAR: "אין רכב פנוי לכל ימי ההזמנה הרב-יומית. אם יתפנה רכב תקבל/י הודעה.",
    WAITLIST_RESOLVED: "שובץ אחרי דיון ברשימת ההמתנה",
    WAITLIST_RESOLVED_DRIVER: "שובצת כנהג/ת אחרי הדיון ברשימת ההמתנה",
    WAITLIST_RESOLVED_PASSENGER: "שובצת כנוסע/ת אחרי הדיון ברשימת ההמתנה",
    WITHDRAWN_BY_MEMBER: "הוסרה על ידך",
  } satisfies Record<StatusReasonCode, string>,
  // Generic fallback for a `status_reason` value that isn't in `statusReason`
  // above (e.g. a code added on the DB side before this file is updated) —
  // renderers must show this instead of the raw UPPER_SNAKE code.
  statusReasonUnknown: "עדכון סטטוס ללא פירוט",
  // SQLSTATE / RPC-message → Hebrew toast (src/lib/rpc.ts `toAppError`).
  errors: {
    reservationOutOfRange: "טיוטת בקשה אפשר להכין ממחר והלאה, עד שלושה חודשים קדימה",
    reservationWeekOpen: "השבוע הזה כבר פתוח לבקשות: הגש/י בקשה רגילה",
    reservationSelfOnly: "טיוטת בקשה היא תמיד בשמך",
    staleVersion: "מישהו אחר שינה את זה בינתיים — טען/י את הגרסה החדשה ונסה/י שוב",
    staleInput: "הבקשות או הנסיעות השתנו מאז הרצת הפתרון — יש להריץ את הפתרון מחדש",
    // RC1U3: publishing refused because the week changed meanwhile (often: another Sadran published or edited it).
    publishStale: "השבוע השתנה בזמן הפרסום (אולי סדרן/ית אחר/ת פרסם/ה או ערך/ה אותו) — בדקו את הלוח ונסו לפרסם שוב",
    notAuthorized: "אין לך הרשאה לבצע פעולה זו",
    publicationDrafts: "לא ניתן לפרסם — בימים שנבחרו יש טיוטות הצעה שלא נשלחו. יש לשלוח או למחוק אותן בלוח.",
    /** R20B7 (owner 2026-11-14): a pending proposal blocks the day; answer, withdraw, or mark them agreed. */
    publicationProposalsPending: "לא ניתן לפרסם — בימים שנבחרו יש הצעות שעוד לא נענו. חכו לתשובה, בטלו אותן, או סמנו שסוכמו.",
    publicationHeldNotices: "לא ניתן לפרסם — בימים שנבחרו יש שינויים מהלוח שעוד לא נשלחו. שלחו אותם (\"שלח הצעות / עדכונים\" בתפריט ⋮ שבלוח).",
    /** REQ §13.112 (a): publishing waits for every plan-B proposal of the day (not bypassable). */
    publicationAlternativesPending: "לא ניתן לפרסם — בימים שנבחרו יש הצעות של תוכנית ב׳ שעוד לא נענו. יש להמתין לתשובה או לבטל אותן בלוח.",
    alternativeNotApplicable: "אי אפשר להציע תוכנית ב׳ לבקשה הזאת (אין תוכנית ב׳, או שהבקשה כבר טופלה)",
    alternativePayloadInvalid: "פרטי ההצעה של תוכנית ב׳ לא תקינים — הרכב או השעות אינם מתאימים לתוכנית שהמבקש/ת כתב/ה",
    alternativeCarRequired: "בחר/י רכב להצעה של תוכנית ב׳ — המערכת לא בוחרת רכב בשבילך",
    requestServedByAlternative: "הבקשה כבר שובצה בתוכנית ב׳ — אי אפשר לערוך אותה. אפשר לבטל אותה ולהגיש בקשה חדשה.",
    alternativeChanged: "המבקש/ת שינה/תה את תוכנית ב׳ אחרי שההצעה נשלחה",
    planANoCar: "אין רכב פנוי לנסיעה המקורית — הבקשה נשארת בתוכנית ב׳",
    planSwitchNotApplicable: "אי אפשר להחליף תוכנית לבקשה הזו",
    alternativeUnavailable: "תוכנית ב׳ כבר לא אפשרית — הרכב תפוס בשעות האלה",
    invalidRange: "טווח התאריכים אינו תקין (עד 400 ימים, סוף אחרי התחלה)",
    lastAdminRequired: "לא ניתן להסיר את ההרשאות של המנהל/ת האחרון/ה במערכת",
    weekNotOpen: "השבוע הזה סגור להגשת בקשות",
    oneWayCarModeRequired: "יש לבחור אופן נסיעה בכיוון אחד",
    /** REQ §88 (owner 2026-09-15): server-side guard — a member who marked "אני לא נוהג/ת" was placed as a driver/relay. */
    nonDriverCannotDrive: "חבר/ה שסימן/ה 'לא נוהג/ת' לא יכול/ה להיות נהג/ת",
    /** REQ §13.93: a non-driver with no driving companion may only file a הקפצה. */
    nonDriverNeedsDropOff: "מי שלא נוהג/ת יכול/ה לבקש רק הקפצה",
    originEqualsDestination: "מקום היציאה והיעד זהים — בחר/י יעד אחר או שנה/י את נקודת היציאה",
    joinOwnRide: "אי אפשר לבקש להצטרף לנסיעה שאת/ה כבר בה",
    /** REQ §13.95 (H3): `set_request_trip_type` — a round trip needs a return time. */
    tripTypeNeedsReturn: "אי אפשר לעבור להלוך-חזור — לבקשה אין שעת חזרה",
    /** REQ §13.112 (c): the server refused a window request (not a single-day round trip, or the slack is not "later only, equal at both ends"). */
    invalidDurationLock: "חלון הזמן שנבחר אינו תקין — צריך הלוך-חזור ביום אחד",
    /** REQ §13.112 (a)/(b): `submit_request` refused the "אם אין רכב" line. */
    invalidFallback: "האפשרות שנבחרה לשורת \"אם אין רכב\" אינה תקינה",
    fallbackNotAllowed: "\"אם אין רכב\" אפשרי רק בהלוך-חזור או בכיוון אחד, ביום אחד",
    alternativeRequired: "בחר/י נקודת הקפצה ושעת הגעה לתוכנית ב׳",
    invalidAlternative: "פרטי תוכנית ב׳ אינם תקינים — בדוק/י את הנקודה והשעות",
    invalidAlternativeTime: "שעות תוכנית ב׳ צריכות להיות באותו יום, בקפיצות של רבע שעה, והאיסוף אחרי ההגעה",
    /** REQ §13.93/SOLVER §3.15: accepting a `changeOrigin` proposal found the car/window no longer free. */
    originChangeUnavailable: "הרכב כבר לא פנוי בנקודת היציאה הזו — יש להריץ הצעה חדשה",
    carNotAtLegOrigin: "הרכב לא נמצא בנקודת היציאה בשעה הזו",
    carMoveInvalid: "העברת הרכב אינה תקינה (שעה, משך, מקום או אנשים)",
    carMoveSamePlace: "נקודת היעד זהה למקום שבו הרכב נמצא",
    legLocationMismatch: "מסלול הנסיעה אינו מתאים לבקשה (נקודת יציאה או יעד שונים)",
    carNextRideElsewhere: "הנסיעה הבאה של הרכב יוצאת ממקום אחר — כיוון אחד היה משאיר אותו ביעד",
    carNotAtLegPlace: "הרכב לא נמצא באף אחד מקצות הנסיעה בשעה הזו",
    shiftCarInvalid: "הרכב שנבחר אינו פעיל במחלקה",
    noEligibleDriver: "אין בנסיעה הזו מי שיכול/ה לנהוג",
    /** REQ §13.93 "Multi-stop rides": submit_request()'s stops payload failed validation. */
    invalidStops: "פרטי העצירות אינם תקינים",
    stopTimesConflict: "אי אפשר לעמוד בכל השעות הקבועות של העצירות — יש לשנות אחת מהן",
    /** REQ §13.110 (b): `submit_request` refused the anchor keys (`invalid_anchor`, `anchor_time_mismatch`). */
    invalidAnchor: "אופן ציון השעה אינו תקין — נסה/י לבחור את השעה מחדש",
    invalidAnchorTime: "השעה שצוינה אינה תקינה (יום, רבע שעה או סדר השעות)",
    invalidPlace: "המקום שנבחר אינו תקין",
    unmergeBaseRequest: "אי אפשר להוציא את הבקשה שהנסיעה נוצרה עבורה",
    joinLegsNotDropOff: "אפשר לחבר לנסיעה אחת רק הקפצה הלוך וחזור",
    joinLegsNotTwoRides: "אין שתי נסיעות נפרדות (הלוך ואיסוף) לחיבור",
    joinLegsSharedRide: "אחת הנסיעות משותפת עם בקשה אחרת — אי אפשר לחבר",
    joinLegsTwoDrivers: "לכל נסיעה כבר יש נהג/ת אחר/ת — אי אפשר לחבר",
    joinLegsOrder: "האיסוף מתחיל לפני שההקפצה מסתיימת — אי אפשר לחבר",
    joinLegsCarBusy: "אין רכב פנוי לכל משך הנסיעה המחוברת",
    requestNotOnRide: "הבקשה כבר אינה חלק מהנסיעה הזאת",
    manualBoostRequiresReason: "יש לציין סיבה להעדפה ידנית",
    requestNotFound: "הבקשה לא נמצאה",
    requestHasRide: "הבקשה כבר משובצת לנסיעה — יש לבטל את הנסיעה במקום למשוך את הבקשה",
    rideNotFound: "הנסיעה לא נמצאה",
    /** TODO UN1: the board's undo refused. */
    undoStale: "אי אפשר לבטל — מאז השתנה משהו באותן נסיעות או בקשות",
    undoNotPossible: "את הפעולה הזו אי אפשר לבטל",
    undoAlreadyNotified: "אי אפשר לבטל — כבר נשלחה על זה הודעה",
    proposalNotFound: "ההצעה לא נמצאה",
    proposalDayPublished: "היום כבר פורסם — הצעות ליום מפורסם נשלחות לחברים ולא מסכמים בוואטסאפ",
    privateCarOwnerOnly: "רכב פרטי — רק הבעלים מוסיף/ה אליו בקשות (אפשר לבקש להצטרף אל הבעלים)",
    ownCarNotFree: "הרכב הפרטי שלך לא פנוי בשעות האלה",
    ownCarRoundTripOnly: "אפשר לשבץ על הרכב הפרטי רק נסיעה הלוך-חזור או הלוך בלבד",
    ownCarOneWayPlace: "בנסיעה הלוך בלבד ברכב הפרטי צריך לבחור מוצא ויעד מהרשימה",
    proposalDayPublic: "היום כבר פורסם — אפשר לשלוח רק הצעה להזזת שעה או לצירוף; בשאר המקרים מתאמים ישירות",
    carNowWeekNotLive: "רכב עכשיו אפשרי רק אחרי שהסידור של השבוע הנוכחי פורסם",
    waitlistGroupUnavailable: "אי אפשר להצטרף לדיון הזה עכשיו (אולי הוא כבר הוכרע, או שהשעות כבר לא חופפות).",
    dayNotPublished: "הסידור ליום הזה טרם פורסם, ולכן אי אפשר עדיין להגיש או לשנות בקשה ליום הזה. אפשר לפנות לסדרן/ית.",
    carChainBroken: "לוח הזמנים של הרכב לא רציף",
    carAwayAtDayEnd: "הרכב לא חוזר הביתה בזמן",
    noHomeLocation: "לא הוגדר מיקום בית למחלקה",
    noCarFree: "אין רכב פנוי לחלון הזמן המבוקש",
    waitlistGroupClosed: "הדיון על הרכב כבר הוכרע",
    waitlistSelectionInvalid: "הבחירה אינה תקפה — יש לרענן ולנסות שוב",
    seriesWeekNotOpen: "אפשר לשמור רכב עד שישה שבועות קדימה, ולא לימים שכבר עברו",
    seriesEditNotSupported: "בקשה רב-יומית משנים כולה — בעריכת הבקשה, או בשיבוץ או הצעה לכל ימיה",
    tiresNoneChecked: "סמנו לפחות צמיג אחד לפני השמירה",
    carNotDiesel: "רק רכב סולר צריך אוראה",
    carLastOwner: "צריך להשאיר לרכב לפחות בעלים אחד",
    seriesSplitInvalid: "אי אפשר לפצל כך — בחרו יום בתוך הנסיעה",
    kilometrageLowerThanLast: "הקילומטראז׳ נמוך מהקריאה האחרונה. אם הקריאה האחרונה שגויה, אחראי/ת הרכב או מנהל/ת הרכבים יכולים לתקן אותה",
    invalidKilometrage: "יש להזין קילומטראז׳ תקין (מספר שלם)",
    seriesCarUnavailable: "הרכב לא פנוי לכל ימי הבקשה הרב-יומית",
    seriesBlockedRide: "הרכב לא פנוי ביום {{day}} בגלל נסיעה של {{name}} {{hours}}",
    seriesBlockedReservation: "הרכב לא פנוי ביום {{day}} בגלל שמירת זמן {{hours}}",
    seriesBlockedMaintenance: "הרכב לא פנוי ביום {{day}} בגלל טיפול מ־{{from}}",
    seriesBlockedHeld: "הרכב עדיין תפוס בגלל הצעה שטרם נענתה: {{name}}, {{day}} {{hours}}",
    seriesBlockedAway: "הרכב לא נמצא בבית: הנסיעה של {{name}} ביום {{day}} {{hours}} משאירה אותו ב{{place}}",
    handoverNotPossible: "אי אפשר להעביר את הנסיעה הזו לנהג/ת אחר/ת",
    handoverDriverInvalid: "האדם שנבחר אינו יכול לנהוג בנסיעה הזו",
    rideDriverNotAssignable: "אי אפשר לשנות את הנהג/ת של הנסיעה הזו",
    /** R24B12 (owner 2026-12-01: reason + what to do): "{{base}} — {{reason}}", then the step to take instead. */
    rideDriverWhy: {
      no_driver: { reason: "לנסיעה אין נהג/ת כרגע", todo: "אפשר לבחור נהג/ת מהרשימה." },
      reservation: { reason: "זו שמירת זמן, לא נסיעה של בקשה", todo: "את מי שנוסע/ת בה משנים בעריכת שמירת הזמן." },
      own_request: { reason: "{{name}} נוהג/ת בבקשה שלו/ה", todo: "כדי להוריד את {{name}} מההגה, בוחרים נהג/ת אחר/ת מהרשימה." },
      same_driver: { reason: "{{name}} כבר נוהג/ת בנסיעה הזו", todo: "אפשר לבחור נהג/ת אחר/ת, או להשאיר כך." },
      several_drivers: { reason: "בנסיעה יש כמה בקשות שנוהגות בעצמן", todo: "קודם מוציאים אחת מהבקשות מהנסיעה, ואז מחליפים נהג/ת." },
      linked: { reason: "הבקשה של {{name}} מחוברת לנסיעה נוספת (כמה ימים, או דרך שמתחלקת לשתי נסיעות)", todo: "את הנהג/ת משנים בעריכת הבקשה של {{name}}." },
      // WH1: the same short reasons the אנשים tab greys the action with
      one_leg_out: { reason: "רק בהלוך — כדי לנהוג צריך להיות בנסיעה הלוך וחזור", todo: "" },
      one_leg_return: { reason: "רק בחזור — כדי לנהוג צריך להיות בנסיעה הלוך וחזור", todo: "" },
      does_not_drive: { reason: "לפי הפרופיל לא נוהג/ת", todo: "" },
      not_member: { reason: "אפשר לשבץ כנהג/ת רק חבר/ה במחלקה", todo: "" },
      already_driver: { reason: "כבר הנהג/ת", todo: "" },
      series: { reason: "נסיעה של כמה ימים — את הנהג/ת מחליפ/ה הסדרן/ית", todo: "" },
    },
    driverNotMember: "הנהג/ת שנבחר/ה אינו/ה חבר/ה במחלקה",
    luggageCapacityViolation: "לרכב אין תא מטען גדול לציוד של הבקשה הזו",
    carFieldsLocked: "אין לך הרשאה לשנות את פרטי הרכב האלה — רק מנהל/ת, סדרן/ית המחלקה או אחראי/ת הרכב",
    carHasUpcomingRides: "לרכב יש נסיעות קרובות. צריך להעביר אותן לרכב אחר או לבטל אותן, ורק אז אפשר להוציא אותו משימוש",
    needsLargeTrunk: "הבקשה צריכה תא מטען גדול, ולרכב אין. אפשר לשבץ בכל זאת באישור מפורש",
    personBusy: "כבר יש נסיעה אחרת בשעות האלה. אפשר להמשיך בכל זאת באישור מפורש",
    rideMoveNeedsAgreement: "השינוי מזיז גם נוסעים אחרים בנסיעה — צריך לאשר שדיברת איתם",
    rideSeatsExceeded: "אין מספיק מקום ברכב לכל האנשים שנבחרו",
    invalidRidePassenger: "פרטי הנוסע/ת אינם תקינים",
    /** REQ item 289 (draft 2026-12-08, owner approval pending): a new stop along the way. */
    rideStopOnRoute: "המקום הזה כבר בדרך — בוחרים אותו ב\"עולה או יורד/ת באמצע…\"",
    rideStopLimit: "אפשר עד 10 עצירות בכל כיוון",
    rideStopNoTrip: "אפשר להוסיף עצירה רק לנסיעה של בקשה",
    rideStopLegMissing: "הנסיעה לא נוסעת בכיוון הזה",
    invalidRideStop: "העצירה אינה תקינה",
    rideStopDetour: "העיקוף ארוך מהמותר",
    ridePersonNotEditable: "את הנהג/ת ואת מי שהגיש/ה את הבקשה לא משנים מכאן",
    rideDriverNotRemovable: "לא ניתן להסיר את הנהג/ת מהנסיעה — יש לבטל את הנסיעה במקום זאת",
    rideWeekNotPublic: "אפשר להוסיף או להסיר נוסעים רק בשבוע שפורסם",
    dayCarSwapBlocked: "החילוף נחסם — נתוני היום השתנו בינתיים, יש לפתוח את החלון הזה מחדש",
    network: "אין חיבור לרשת — נסה/י שוב",
    serverBusy: "השרת עמוס כרגע — נסה/י שוב בעוד רגע",
    unknown: "אירעה שגיאה. נסה/י שוב",
    constraintViolation: "הנתונים לא עומדים בכללי המערכת — בדוק/י את השדות",
    duplicateValue: "ערך כזה כבר קיים",
    errorCode: "קוד תקלה",
    pushUnsupported: "המכשיר או הדפדפן אינם תומכים בהתראות",
    pushPermissionDenied: "ההרשאה להתראות חסומה בהגדרות המכשיר או הדפדפן",
    pushVapidKeyInvalid: "הגדרת ההתראות באתר אינה תקינה",
    pushServiceWorkerTimeout: "הכנת ההתראות במכשיר ארכה זמן רב מדי",
    pushSubscriptionIncomplete: "לא התקבלו פרטי הרשמה מלאים להתראות",
    pushSubscriptionFailed: "לא ניתן להירשם להתראות במכשיר הזה",
    invalidEmail: "כתובת אימייל לא תקינה",
  },
  proposalStatus: {
    draft: "טיוטה",
    sent: "נשלחה",
    accepted: "אושרה",
    declined: "נדחתה",
    expired: "פקעה",
    withdrawn: "בוטלה",
    applied: "יושמה",
  },
  phase: {
    upcoming: "טרם נפתח",
    open: "פתוח לבקשות",
    solving: "בהכנה",
    published: "פורסם",
    live: "פעיל",
    archived: "בארכיון",
  },
  // The single notification_event → Hebrew label map (docs/REFACTOR_BACKLOG.md
  // §5.3 — this used to be duplicated as `notificationEventLabels` in
  // `he.admin.ts`, deleted). Used by the mute list / inbox filters and by
  // the admin templates screen (`he.notif[event]`). Message copy itself
  // comes from the DB-seeded `notification_templates` table, not from here.
  // Keyed by the DB enum's own snake_case values (not this file's usual
  // camelCase) so lookups by a typed `notification_event` value work
  // directly, and `satisfies Record<NotificationEvent, string>` below makes
  // a missing/added enum literal fail `npm run typecheck`.
  notif: {
    window_open: "נפתח חלון בקשות",
    window_closing: "חלון הבקשות נסגר בקרוב",
    window_closed_solve_now: "הבקשות נסגרו — להריץ פותר",
    publish_reminder: "תזכורת לפרסום",
    published: "הסידור פורסם",
    outcome_changed: "הבקשה שלך השתנתה",
    proposal_received: "הצעה מהסדרן/ית",
    proposal_answered: "תשובה להצעה",
    freed_slot: "מקום התפנה",
    freed_slot_auto: "מקום שובץ אוטומטית",
    claim_approved: "בקשת הצטרפות אושרה",
    claim_declined: "בקשת הצטרפות נדחתה",
    claim_contested: "כמה בקשות למקום שהתפנה",
    maintenance_affects: "טיפול רכב משפיע על נסיעה",
    late_request: "בקשה מאוחרת",
    waitlisted_request: "בקשה ברשימת המתנה",
    auto_approved: "שובץ אוטומטית",
    request_changed: "בקשה עודכנה",
    access_request: "בקשת הרשמה חדשה",
    access_approved: "ההרשמה אושרה",
    status_changed: "שינוי בסטטוס או בתפקיד",
    car_care: "טיפול ברכב",
    car_task: "משימה לפני הנסיעה ברכב",
    waitlist_contested: "רשימת המתנה משותפת",
    waitlist_resolved: "רשימת ההמתנה הוסדרה",
    window_changed: "מועד סגירת הבקשות השתנה",
    car_swapped: "הרכב שלך הוחלף",
    test_notification: "התראת בדיקה",
    changelog: "מה חדש",
    companion_added: "נרשמת כנוסע/ת בבקשה של מישהו",
    ride_edited: "מישהו שינה את הנסיעה שלך",
    driver_reminder: "תזכורת לצאת לנסיעה שאני נוהג/ת בה",
    ride_editor_added: "מישהו נתן לך לערוך את הנסיעות שלו",
    private_car_changed: "שינוי ברכב פרטי שבבעלותי",
  } satisfies Record<NotificationEvent, string>,
  car: {
    status: {
      active: "פעיל",
      maintenance: "בטיפול",
      retired: "הוצא משימוש",
    },
    type: {
      shared: "משותף",
      temporary: "רכב פרטי",
    },
    /** FU1 (REQ item 217). */
    fuel: {
      gasoline: "בנזין",
      diesel: "סולר",
      electric: "חשמלי",
    } satisfies Record<CarFuelType, string>,
    fuelLabel: "סוג דלק",
    fuelUnset: "לא צוין",
  },
  days: {
    short: ["א", "ב", "ג", "ד", "ה", "ו", "ש"] as readonly string[],
    /** Geresh (U+05F3) appended after a short weekday letter, e.g. "ד׳" — kept
     * here so `formatDayDate` (`src/lib/dayLabels.ts`) never inlines Hebrew. */
    geresh: "׳",
    long: [
      "ראשון",
      "שני",
      "שלישי",
      "רביעי",
      "חמישי",
      "שישי",
      "שבת",
    ] as readonly string[],
  },
  common: {
    /** Owner 2026-11-17: the saved copy is on screen while the fresh data arrives. */
    syncing: "מסנכרן…",
    cancel: "ביטול",
    confirm: "אישור",
    save: "שמירה",
    back: "חזרה",
    retry: "נסה/י שוב",
    loading: "טוען…",
    notFound: "הדף לא נמצא",
    backHome: "חזרה לדף הבית",
    skipToContent: "דלג לתוכן הראשי",
  },
  offline: {
    banner: "אין חיבור לאינטרנט — מוצג הסידור האחרון שנשמר",
  },
} as const;

export type Dictionary = typeof he;

type DotPaths<T> = T extends string
  ? never
  : T extends readonly unknown[]
    ? never
    : {
        [K in keyof T & string]: T[K] extends string
          ? K
          : T[K] extends readonly unknown[]
            ? never
            : `${K}.${DotPaths<T[K]>}`;
      }[keyof T & string];

/**
 * Dot-path keys for every Hebrew string leaf (excludes array leaves like
 * `days.short`/`days.long`, which are read directly off `he` instead).
 */
export type TranslationKey = DotPaths<Dictionary>;

function getByPath(source: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, segment) => {
    if (acc !== null && typeof acc === "object" && segment in acc) {
      return (acc as Record<string, unknown>)[segment];
    }
    return undefined;
  }, source);
}

/** Looks up a Hebrew string (or string array, e.g. `days.short`) by dot-path key. */
export function t(key: TranslationKey): string {
  const value = getByPath(he, key);
  if (typeof value !== "string") {
    throw new Error(`Missing i18n key: "${key}"`);
  }
  return value;
}

/**
 * Looks up a Hebrew string and substitutes `{{name}}` placeholders (the
 * convention used throughout UX_FLOWS.md §6/§7). A minimal, additive
 * complement to `t()` for the handful of screen strings that carry
 * variables (`home.emptyRequestsOpen`, …) — most screens compose the
 * dynamic part (a name, a time) as a separate `<span dir="ltr">` instead.
 */
export function tv(key: TranslationKey, vars: Record<string, string>): string {
  return t(key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) => vars[name] ?? "");
}
