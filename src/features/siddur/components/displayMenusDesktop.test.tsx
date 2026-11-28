import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MyWeekDisplayMenu } from "@/features/requests/myWeek/MyWeekDisplayMenu";
import { BoardDisplayMenu } from "@/features/sadran/board/components/BoardDisplayMenu";
import { he } from "@/i18n/he";

import { SiddurDisplayMenu } from "./SiddurDisplayMenu";

// SB1 (owner 2026-11-25/28): on a computer the eye menus offer no cards/table, landscape or zoom buttons (only the
// table exists, the browser zooms); a reset stays only while a zoom level saved earlier is not 100%.
const desktop = vi.hoisted(() => ({ value: false }));
vi.mock("@/components/useIsDesktop", () => ({ useIsDesktop: () => desktop.value }));

const open = (testId: string) => fireEvent.keyDown(screen.getByTestId(testId), { key: "Enter" });
const shared = { zoom: 1, onZoomChange: vi.fn(), table: true, onTableChange: vi.fn(), showEarlyHours: false, onShowEarlyHoursChange: vi.fn() };

const menus = [
  { name: "siddur", trigger: "siddur-display-menu-trigger", render: (zoom: number) => <SiddurDisplayMenu {...shared} zoom={zoom} /> },
  { name: "board", trigger: "board-display-menu-trigger", render: (zoom: number) => <BoardDisplayMenu {...shared} zoom={zoom} showLegend={false} onShowLegendChange={vi.fn()} /> },
] as const;

describe("eye menus on a computer (SB1)", () => {
  beforeEach(() => { desktop.value = true; });

  for (const menu of menus) {
    it(`${menu.name}: no cards/table, landscape or zoom buttons; no reset at 100%`, () => {
      render(menu.render(1));
      open(menu.trigger);
      expect(screen.queryByText(he.tableView.cards)).not.toBeInTheDocument();
      expect(screen.queryByText(he.tableView.landscape)).not.toBeInTheDocument();
      expect(screen.queryByText(he.tableView.zoomIn)).not.toBeInTheDocument();
      expect(screen.queryByText(he.tableView.zoomOut)).not.toBeInTheDocument();
      expect(screen.queryByText(he.tableView.resetZoom)).not.toBeInTheDocument();
    });

    it(`${menu.name}: a saved zoom level keeps only the reset`, () => {
      render(menu.render(1.25));
      open(menu.trigger);
      expect(screen.getByText(he.tableView.resetZoom)).toBeInTheDocument();
      expect(screen.queryByText(he.tableView.zoomIn)).not.toBeInTheDocument();
    });
  }

  it("/my week view: the same", () => {
    const { unmount } = render(<MyWeekDisplayMenu view="week" onViewChange={vi.fn()} zoom={1} onZoomChange={vi.fn()} />);
    open("my-display-menu-trigger");
    expect(screen.queryByText(he.tableView.resetZoom)).not.toBeInTheDocument();
    expect(screen.queryByText(he.tableView.zoomIn)).not.toBeInTheDocument();
    unmount();
    render(<MyWeekDisplayMenu view="week" onViewChange={vi.fn()} zoom={0.8} onZoomChange={vi.fn()} />);
    open("my-display-menu-trigger");
    expect(screen.getByText(he.tableView.resetZoom)).toBeInTheDocument();
  });
});

describe("eye menus on a phone keep everything (SB1)", () => {
  beforeEach(() => { desktop.value = false; });

  it("siddur: cards/table, landscape and zoom", () => {
    render(menus[0].render(1));
    open(menus[0].trigger);
    expect(screen.getByText(he.tableView.cards)).toBeInTheDocument();
    expect(screen.getByText(he.tableView.landscape)).toBeInTheDocument();
    expect(screen.getByText(he.tableView.zoomIn)).toBeInTheDocument();
  });
});
