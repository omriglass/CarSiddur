// REQ §13.177 (c) (owner 2026-11-01): a request I filed for someone else and do not ride on myself — I am neither its
// requester nor a companion on it. Hidden on "my rides" unless its display option is on, and never painted as mine
// (the purple "my ride" colour) on the siddur or the /my week view.
import type { MyRequestRow } from "./api";

export function isFiledForOther(row: Pick<MyRequestRow, "filedById" | "requesterId" | "companionIds">, viewerId: string | undefined): boolean {
  return !!viewerId && row.filedById === viewerId && !!row.requesterId && row.requesterId !== viewerId
    && !(row.companionIds ?? []).includes(viewerId);
}

/**
 * REQ item 295 (owner 2026-12-23): a request I read only because its owner lets me edit their rides (or shares a child with
 * me), or because my child is on it. Being named on the request always wins: it is my trip too, whoever filed it.
 */
export function isOthersRequest(row: Pick<MyRequestRow, "editorOf" | "childOf" | "companionOf">): boolean {
  return row.companionOf == null && (!!row.editorOf || !!row.childOf);
}

/** Whether "my rides" lists a request: always when I am on it; someone else's only with its display option on (REQ §13.177, §13.202). */
export function showsOnMyRides(
  row: Pick<MyRequestRow, "filedById" | "requesterId" | "companionIds" | "editorOf" | "editorVia" | "childOf" | "companionOf">,
  viewerId: string | undefined,
  prefs: { showFiledForOthers: boolean; showEditorRides: boolean; showCoParentRides: boolean; showKidsRides: boolean },
): boolean {
  if (isFiledForOther(row, viewerId)) return prefs.showFiledForOthers;
  if (!isOthersRequest(row)) return true;
  return (!!row.editorOf && ((prefs.showEditorRides && !!row.editorVia?.named) || (prefs.showCoParentRides && !!row.editorVia?.coParent)))
    || (!!row.childOf && prefs.showKidsRides);
}

/** Ids of my requests that are my own trips (not only filed for someone else, nor someone's I may edit or my child is on — REQ §13.202). */
export function ownRequestIds(rows: readonly (Pick<MyRequestRow, "filedById" | "requesterId" | "companionIds" | "editorOf" | "childOf" | "companionOf"> & { id: string })[], viewerId: string | undefined): Set<string> {
  return new Set(rows.filter((row) => !isFiledForOther(row, viewerId) && !isOthersRequest(row)).map((row) => row.id));
}
