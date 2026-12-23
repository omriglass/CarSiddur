import { describe, expect, it } from "vitest";

import { isFiledForOther, isOthersRequest, ownRequestIds, showsOnMyRides } from "./filedForOther";

const ME = "me";

describe("isFiledForOther (REQ §13.177 c)", () => {
  it("is a request I filed for someone else", () => {
    expect(isFiledForOther({ filedById: ME, requesterId: "dana" }, ME)).toBe(true);
  });
  it("is not my own request, nor one I filed for myself", () => {
    expect(isFiledForOther({ filedById: ME, requesterId: ME }, ME)).toBe(false);
    expect(isFiledForOther({ filedById: null, requesterId: ME }, ME)).toBe(false);
  });
  it("is not one I filed and ride on as a companion", () => {
    expect(isFiledForOther({ filedById: ME, requesterId: "dana", companionIds: [ME] }, ME)).toBe(false);
  });
  it("is not someone else's request I am named on", () => {
    expect(isFiledForOther({ filedById: "dana", requesterId: "dana", companionIds: [ME] }, ME)).toBe(false);
  });
  it("ownRequestIds leaves the filed-for-others out", () => {
    expect([...ownRequestIds([{ id: "a", filedById: ME, requesterId: "dana" }, { id: "b", filedById: ME, requesterId: ME }], ME)]).toEqual(["b"]);
  });
});

describe("a request I am named on is always mine to see (REQ item 295)", () => {
  const OFF = { showFiledForOthers: false, showEditorRides: false, showCoParentRides: false, showKidsRides: false };
  const omris = { filedById: "omri", requesterId: "omri", editorOf: null, editorVia: null, childOf: null, companionOf: null, companionIds: [] as string[] };
  const editor = { ...omris, editorOf: "Omri", editorVia: { named: true, coParent: false } };
  const coParent = { ...omris, editorOf: "Omri", editorVia: { named: false, coParent: true } };
  const named = { companionOf: "Omri", companionIds: [ME] };

  it("shows with every option off: no tie, his ride editor, his co-parent", () => {
    for (const row of [omris, editor, coParent]) expect(showsOnMyRides({ ...row, ...named }, ME, OFF)).toBe(true);
  });
  it("shows when it was filed in my name", () => {
    expect(showsOnMyRides({ ...omris, requesterId: ME }, ME, OFF)).toBe(true);
  });
  it("counts as my own trip, not as the owner's", () => {
    expect(isOthersRequest({ ...editor, ...named })).toBe(false);
    expect([...ownRequestIds([{ id: "a", ...editor, ...named }, { id: "b", ...editor }], ME)]).toEqual(["a"]);
  });
  it("an owner's request I am not on still needs its own display option", () => {
    expect(showsOnMyRides(editor, ME, OFF)).toBe(false);
    expect(showsOnMyRides(editor, ME, { ...OFF, showCoParentRides: true })).toBe(false);
    expect(showsOnMyRides(editor, ME, { ...OFF, showEditorRides: true })).toBe(true);
    expect(showsOnMyRides(coParent, ME, { ...OFF, showCoParentRides: true })).toBe(true);
  });
  it("my child's request and one I only filed for another keep their options", () => {
    const child = { ...omris, childOf: "Noa" };
    expect(showsOnMyRides(child, ME, OFF)).toBe(false);
    expect(showsOnMyRides(child, ME, { ...OFF, showKidsRides: true })).toBe(true);
    const filed = { ...omris, filedById: ME, requesterId: "dana" };
    expect(showsOnMyRides(filed, ME, OFF)).toBe(false);
    expect(showsOnMyRides(filed, ME, { ...OFF, showFiledForOthers: true })).toBe(true);
  });
});
