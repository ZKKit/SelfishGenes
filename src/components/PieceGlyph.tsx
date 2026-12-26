import { BLACK, CANCER, WHITE, type CellValue } from "../engine";

export type PieceKind = "black" | "white" | "cancer";

export function pieceKind(value: CellValue): PieceKind | null {
  if (value === BLACK) return "black";
  if (value === WHITE) return "white";
  if (value === CANCER) return "cancer";
  return null;
}

export function cellDescription(value: CellValue): string {
  if (value === BLACK) return "Black cell";
  if (value === WHITE) return "White cell";
  if (value === CANCER) return "Cancer cell";
  return "empty";
}

interface PieceGlyphProps {
  value: CellValue;
  className?: string;
}

/**
 * Purely decorative piece artwork. The surrounding button, card, or table cell
 * always supplies the accessible label; the glyph itself is hidden from AT.
 */
export function PieceGlyph({ value, className = "" }: PieceGlyphProps) {
  const kind = pieceKind(value);
  if (kind === null) return null;
  return (
    <span className={`piece-glyph piece-glyph--${kind} ${className}`.trim()} aria-hidden="true">
      <span className="piece-glyph__body" />
    </span>
  );
}
