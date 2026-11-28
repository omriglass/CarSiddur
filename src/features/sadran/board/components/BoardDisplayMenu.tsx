import { Eye, List, RotateCw, Table2, ZoomIn, ZoomOut } from "lucide-react";

import { PINCH_ZOOM_MAX, PINCH_ZOOM_MIN, zoomIn, zoomOut } from "@/components/pinchZoom";
import { Button } from "@/components/ui/button";
import { useIsDesktop } from "@/components/useIsDesktop";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLandscapeToggle } from "@/components/useLandscapeToggle";
import { he } from "@/i18n/he";

interface BoardDisplayMenuProps {
  table: boolean;
  onTableChange: (table: boolean) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  showEarlyHours: boolean;
  onShowEarlyHoursChange: (value: boolean) => void;
  showLegend: boolean;
  onShowLegendChange: (value: boolean) => void;
}

/**
 * Board "display" icon menu (UX_FLOWS.md §4.2 mobile header — `Eye` icon),
 * rendered at every width (owner correction, 2026-09-10): replaces the old
 * always-visible `TableViewControls` row *and* the standalone "show early
 * hours" toggle next to `WeekStrip` — every display option (list/table,
 * zoom, early hours, legend) lives only here now, on the board. Modeled on
 * `features/siddur/components/SiddurDisplayMenu.tsx` (same shape, plus a
 * "show legend" toggle) but kept as a sibling file so the member siddur
 * screen's own menu is untouched.
 */
export function BoardDisplayMenu({
  table, onTableChange, zoom, onZoomChange, showEarlyHours, onShowEarlyHoursChange, showLegend, onShowLegendChange,
}: BoardDisplayMenuProps) {
  const { landscape, rotateHint, enterLandscape, exitLandscape } = useLandscapeToggle(onTableChange);
  // SB1 (owner 2026-11-25): a computer shows only the table, so the view choice and "landscape" are phone options.
  const desktop = useIsDesktop();
  // Zoom (owner 2026-11-28): a computer has the browser's zoom; only a reset stays, for a level saved earlier.

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={he.sadranBoard.displayMenu}
          data-testid="board-display-menu-trigger"
        >
          <Eye className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {desktop ? null : (
          <>
            <DropdownMenuLabel>{he.tableView.label}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={table ? "table" : "cards"}
              onValueChange={(value) => {
                if (value === "table") onTableChange(true);
                else { onTableChange(false); void exitLandscape(); }
              }}
            >
              <DropdownMenuRadioItem value="cards"><List className="me-2 size-4" aria-hidden="true" />{he.tableView.cards}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="table"><Table2 className="me-2 size-4" aria-hidden="true" />{he.tableView.table}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        )}
        {table || desktop ? (
          <>
            {desktop ? null : <DropdownMenuSeparator />}
            {desktop ? null : (
              <DropdownMenuItem
                disabled={zoom <= PINCH_ZOOM_MIN}
                onSelect={(e) => { e.preventDefault(); onZoomChange(zoomOut(zoom)); }}
              >
                <ZoomOut className="me-2 size-4" aria-hidden="true" />{he.tableView.zoomOut}
              </DropdownMenuItem>
            )}
            {desktop && zoom === 1 ? null : (
              <DropdownMenuItem onSelect={(e) => { e.preventDefault(); onZoomChange(1); }}>
                <span className="me-2" dir="ltr">{Math.round(zoom * 100)}%</span>{he.tableView.resetZoom}
              </DropdownMenuItem>
            )}
            {desktop ? null : (
              <DropdownMenuItem
                disabled={zoom >= PINCH_ZOOM_MAX}
                onSelect={(e) => { e.preventDefault(); onZoomChange(zoomIn(zoom)); }}
              >
                <ZoomIn className="me-2 size-4" aria-hidden="true" />{he.tableView.zoomIn}
              </DropdownMenuItem>
            )}
            {desktop ? null : (
              <DropdownMenuItem onSelect={(e) => { e.preventDefault(); void (landscape ? exitLandscape() : enterLandscape()); }}>
                <RotateCw className="me-2 size-4" aria-hidden="true" />{landscape ? he.tableView.exitLandscape : he.tableView.landscape}
              </DropdownMenuItem>
            )}
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={showEarlyHours}
          onCheckedChange={onShowEarlyHoursChange}
          onSelect={(e) => e.preventDefault()}
        >
          {showEarlyHours ? he.board.hideEarlyHours : he.board.showEarlyHours}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={showLegend}
          onCheckedChange={onShowLegendChange}
          onSelect={(e) => e.preventDefault()}
        >
          {showLegend ? he.sadranBoard.hideLegend : he.sadranBoard.showLegend}
        </DropdownMenuCheckboxItem>
        {rotateHint ? <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">{he.tableView.rotateHint}</p> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
