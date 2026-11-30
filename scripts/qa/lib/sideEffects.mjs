// QS1 / DP1-8: who did an action change, and were they told? Shared by the QA launcher (every changing
// qa:sadran / qa:member command), scripts/test-api.mjs ("act on others") and the whole-week check.
//
//   const before = snapshot({ container, dept, week });
//   ... the action ...
//   const effects = sideEffects({ container, dept, week, actorId, before });   // takes the "after" snapshot itself
//   console.log(formatSideEffects(effects));
//
// A person's view = per request they file or are named on, and per ride they are on (person-views.sql): status,
// hours, places, car, driver, route, who rides with them. Everyone but the actor whose view changed is listed with how
// they heard: `sent` (an inbox notice), `held` (waiting for the board's "send all"), `digest` (the Sadran's combined
// notice), `seen at publish` (an unpublished day: members cannot see it yet) or `SILENT` (a published / live day and
// no notice at all). Read-only: plain SELECTs through `docker exec psql`.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const VIEWS_SQL = readFileSync(path.join(here, "..", "person-views.sql"), "utf8");

function psql(container, sql, vars = {}) {
  const args = ["exec", "-i", container, "psql", "-q", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1"];
  for (const [k, v] of Object.entries(vars)) args.push("-v", `${k}=${v}`);
  args.push("-f", "-");
  return execFileSync("docker", args, { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

/** One department week as every person sees it. */
export function snapshot({ container, dept, week }) {
  const out = psql(container, VIEWS_SQL, { dept, week });
  const snap = { now: null, pub: new Set(), views: new Map() };
  for (const line of out.split("\n")) {
    if (!line) continue;
    const [kind, ...rest] = line.split("|");
    if (kind === "NOW") snap.now = rest.join("|");
    else if (kind === "PUB") snap.pub.add(rest[0]);
    else if (kind === "VIEW") {
      const [person, key, day, ...json] = rest;
      snap.views.set(`${person}|${key}`, { person, key, day, v: JSON.parse(json.join("|")) });
    }
  }
  return snap;
}

/** What changed per person and key: added (newly on it), removed (no longer on it / gone), changed (fields). */
export function diffViews(before, after) {
  const out = [];
  for (const [id, b] of before.views) {
    const a = after.views.get(id);
    if (!a) { out.push({ person: b.person, key: b.key, day: b.day, kind: "removed", changes: [] }); continue; }
    const changes = [];
    for (const f of new Set([...Object.keys(b.v), ...Object.keys(a.v)])) {
      if (JSON.stringify(b.v[f] ?? null) !== JSON.stringify(a.v[f] ?? null)) changes.push({ field: f, from: b.v[f] ?? null, to: a.v[f] ?? null });
    }
    if (changes.length) out.push({ person: b.person, key: b.key, day: a.day, kind: "changed", changes });
  }
  for (const [id, a] of after.views) {
    if (!before.views.has(id)) out.push({ person: a.person, key: a.key, day: a.day, kind: "added", changes: [] });
  }
  return out;
}

/** Fields whose change alone is not a change to the person's own trip (owner to confirm). */
export const MINOR_FIELDS = new Set(["with"]);

const uuidList = (ids) => `{${[...ids].join(",")}}`;

/** Notices that reached each person after `since`: inbox rows, held board notices, Sadran digest items. */
export function noticesSince({ container, since, persons }) {
  const byPerson = new Map();
  if (!persons.size) return byPerson;
  const sql = `
    select 'N|' || recipient_id || '|sent|' || event from public.notifications
     where created_at > :'since' and recipient_id = any(:'persons'::uuid[])
    union all
    select 'N|' || recipient_id || '|held|' || event from public.held_notices
     where updated_at > :'since' and recipient_id = any(:'persons'::uuid[])
    union all
    select 'N|' || recipient_id || '|digest|' || kind from public.sadran_digest_items
     where updated_at > :'since' and recipient_id = any(:'persons'::uuid[]);`;
  for (const line of psql(container, sql, { since, persons: uuidList(persons) }).split("\n")) {
    if (!line) continue;
    const [, person, how, event] = line.split("|");
    if (!byPerson.has(person)) byPerson.set(person, { sent: [], held: [], digest: [] });
    byPerson.get(person)[how].push(event);
  }
  return byPerson;
}

function names({ container, persons }) {
  const map = new Map();
  if (!persons.size) return map;
  const out = psql(container, "select id || '|' || coalesce(nullif(display_name, ''), nullif(full_name, ''), email, '?') from public.profiles where id = any(:'persons'::uuid[]);", { persons: uuidList(persons) });
  for (const line of out.split("\n")) { if (line) { const [id, name] = line.split("|"); map.set(id, name); } }
  return map;
}

/**
 * Everyone other than the actor whose view changed between `before` and now, with how they heard.
 * `actorId` may be null (a cron / system step: then nobody is excluded).
 */
export function sideEffects({ container, dept, week, actorId, before, after: afterIn }) {
  const after = afterIn ?? snapshot({ container, dept, week });
  const changed = diffViews(before, after).filter((d) => d.person !== actorId);
  const persons = new Set(changed.map((d) => d.person));
  const notices = noticesSince({ container, since: before.now, persons });
  const who = names({ container, persons });
  return changed.map((d) => {
    const n = notices.get(d.person) ?? { sent: [], held: [], digest: [] };
    const visible = before.pub.has(d.day) || after.pub.has(d.day);
    const told = n.sent.length ? "sent" : n.held.length ? "held" : n.digest.length ? "digest" : visible ? "SILENT" : "seen at publish";
    // Only who else rides changed (a co-rider joined / left): reported, not counted as a silent change to this person.
    const minor = d.kind === "changed" && d.changes.every((c) => MINOR_FIELDS.has(c.field));
    return { ...d, name: who.get(d.person) ?? d.person.slice(-8), told, minor, events: [...n.sent, ...n.held, ...n.digest] };
  });
}

const short = (key) => key.replace(/^(req|ride):.*(.{8})$/, "$1:$2");
const show = (x) => (x === null ? "-" : String(x));

/** Lines for a terminal: "SIDE EFFECTS" block, or nothing when the action changed nobody else. */
export function formatSideEffects(effects) {
  if (!effects.length) return "";
  const lines = ["SIDE EFFECTS (people other than the actor whose view changed):"];
  for (const e of effects) {
    const what = e.kind === "changed" ? e.changes.map((c) => `${c.field} ${show(c.from)} -> ${show(c.to)}`).join("; ") : e.kind === "added" ? "now on it" : "no longer on it";
    lines.push(`  ${e.told === "SILENT" && !e.minor ? "SILENT " : e.minor ? "(co-riders only) " : ""}${e.name} ${short(e.key)} (${e.day}): ${what} [${e.told}${e.events.length ? `: ${[...new Set(e.events)].join(",")}` : ""}]`);
  }
  return lines.join("\n");
}

/** Append one JSON line per effect (QA runs: <out>/side-effects.jsonl). */
export function effectsJsonl(effects, meta) {
  return effects.map((e) => JSON.stringify({ at: new Date().toISOString(), ...meta, ...e })).join("\n") + (effects.length ? "\n" : "");
}

/** DP1-2: a person listed twice on one leg of a ride (ride id suffix + person), from the stored ride rows. */
export function personTwice({ container, dept, week }) {
  const sql = `
    select right(r.ride_id::text, 8) || ' ' || (p->>'person_id') || ' ' || coalesce(p->>'leg', 'both')
    from public.ride_rows r join public.rides x on x.id = r.ride_id, jsonb_array_elements(r.row->'people') p
    where r.department_id = :'dept' and r.week_start = :'week' and x.status <> 'cancelled' and p->>'person_id' is not null
    group by r.ride_id, p->>'person_id', coalesce(p->>'leg', 'both') having count(*) > 1;`;
  return psql(container, sql, { dept, week }).split("\n").filter(Boolean);
}
