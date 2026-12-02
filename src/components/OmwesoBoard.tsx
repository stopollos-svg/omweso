import React from 'react';
import {
  BoardState,
  COL_LETTERS,
  MoveOption,
  MoveStep,
  Player,
  formatPitCoord,
  gridToPit,
  isInnerPit,
  pitToCol,
} from '../engine/omweso';
import { RotateCcw, ArrowRight, Sparkles } from 'lucide-react';

interface OmwesoBoardProps {
  board: BoardState;
  currentTurn: Player;
  isAnimating: boolean;
  isAIThinking: boolean;
  activeStep: MoveStep | null;
  legalMoves: MoveOption[];
  hoveredMove: MoveOption | null;
  hintMove: MoveOption | null;
  pendingReversePit: { player: Player; pitIndex: number; forward: MoveOption; reverse: MoveOption } | null;
  isCustomSetup: boolean;
  customSetupOwner?: Player;
  customRemainingSeeds: number;
  customTapDelta?: 1 | -1;
  showFlowGuides: boolean;
  onPitClick: (owner: Player, pitIndex: number) => void;
  onPitHover: (owner: Player, pitIndex: number | null) => void;
  onChooseDirection: (move: MoveOption) => void;
  onCancelDirection: () => void;
  onCustomAdjust: (owner: Player, pitIndex: number, delta: number) => void;
}

// Deterministic organic seed offsets inside a spherical pit (percentage from center)
const SEED_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-19, -15],
  [20, 14],
  [-18, 18],
  [18, -17],
  [0, -25],
  [0, 25],
  [-27, 2],
  [27, -2],
  [-10, -6],
  [11, 7],
  [-9, 12],
  [10, -11],
  [0, 9],
];

function renderSeeds(count: number) {
  const visible = Math.min(count, SEED_POSITIONS.length);
  const seeds = [];
  for (let i = 0; i < visible; i++) {
    const [dx, dy] = SEED_POSITIONS[i];
    const singleOffset = count === 1 ? [0, 0] : [dx, dy];
    seeds.push(
      <span
        key={i}
        className="empiki-seed absolute rounded-full w-[18%] h-[18%] transition-transform duration-150 pointer-events-none"
        style={{
          left: `calc(50% + ${singleOffset[0]}%)`,
          top: `calc(50% + ${singleOffset[1]}%)`,
          transform: 'translate(-50%, -50%)',
        }}
      />
    );
  }
  return seeds;
}

export const OmwesoBoard: React.FC<OmwesoBoardProps> = ({
  board,
  currentTurn,
  isAnimating,
  isAIThinking,
  activeStep,
  legalMoves,
  hoveredMove,
  hintMove,
  pendingReversePit,
  isCustomSetup,
  customSetupOwner = 'south',
  customRemainingSeeds,
  customTapDelta = 1,
  showFlowGuides,
  onPitClick,
  onPitHover,
  onChooseDirection,
  onCancelDirection,
  onCustomAdjust,
}) => {
  const popoverAlignClass = (colIdx: number) => {
    if (colIdx <= 1) return 'left-0';
    if (colIdx >= 6) return 'right-0';
    return 'left-1/2 -translate-x-1/2';
  };
  const rows = [0, 1, 2, 3];
  const cols = [0, 1, 2, 3, 4, 5, 6, 7];

  const getMovesForPit = (owner: Player, pitIndex: number): MoveOption[] =>
    legalMoves.filter((m) => m.player === owner && m.pitIndex === pitIndex);

  const isCapturedHighlight = (owner: Player, pitIndex: number): boolean => {
    if (!activeStep || activeStep.type !== 'CAPTURE') return false;
    const targetOwner = activeStep.actor === 'south' ? 'north' : 'south';
    if (owner !== targetOwner) return false;
    return pitToCol(owner, pitIndex) === activeStep.capturedCol;
  };

  const isHoveredCaptureTarget = (owner: Player, pitIndex: number): boolean => {
    if (!hoveredMove || hoveredMove.preview.capturedTotal === 0) return false;
    const targetOwner = hoveredMove.player === 'south' ? 'north' : 'south';
    if (owner !== targetOwner) return false;
    const col = pitToCol(owner, pitIndex);
    return hoveredMove.preview.capturedCols.includes(col);
  };

  return (
    <div className="relative w-full select-none">
      {/* Board outer carved mahogany slab */}
      <div className="wood-board rounded-2xl p-2.5 sm:p-4 lg:p-5 border border-amber-200/15">
        {/* Column headers A - H etched along top wood rim */}
        <div className="grid grid-cols-8 gap-1.5 sm:gap-2.5 lg:gap-3.5 mb-1 sm:mb-1.5 px-0.5 sm:px-1">
          {COL_LETTERS.map((letter) => (
            <div
              key={letter}
              className="text-center text-[10px] sm:text-[11px] font-mono font-medium tracking-wider text-amber-100/50"
            >
              {letter}
            </div>
          ))}
        </div>

        {/* North Territory (Rows 0 & 1) */}
        <div className="space-y-1.5 sm:space-y-2.5">
          {rows.slice(0, 2).map((rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-8 gap-1.5 sm:gap-2.5 lg:gap-3.5">
              {cols.map((colIdx) => {
                const { owner, pitIndex } = gridToPit(rowIdx, colIdx);
                const count = board[owner][pitIndex];
                const pitMoves = getMovesForPit(owner, pitIndex);
                const isTurnPlayable =
                  !isCustomSetup &&
                  !isAnimating &&
                  !isAIThinking &&
                  owner === currentTurn &&
                  pitMoves.length > 0;

                const isActiveDrop =
                  activeStep &&
                  activeStep.pitOwner === owner &&
                  activeStep.pitIndex === pitIndex;

                const isLapAnchor =
                  activeStep &&
                  activeStep.actor === owner &&
                  activeStep.lapStartPit === pitIndex;

                const isCapTarget = isCapturedHighlight(owner, pitIndex);
                const isHoverCap = isHoveredCaptureTarget(owner, pitIndex);
                const isHint =
                  hintMove && hintMove.player === owner && hintMove.pitIndex === pitIndex;
                const hasReverse = pitMoves.some((m) => m.direction === -1);
                const hasForwardCap = pitMoves.some(
                  (m) => m.direction === 1 && m.preview.capturedTotal > 0
                );

                return (
                  <div key={`${rowIdx}-${colIdx}`} className="relative flex flex-col items-center">
                    <button
                      type="button"
                      disabled={!isTurnPlayable && !(isCustomSetup && owner === customSetupOwner)}
                      onClick={() => {
                        if (isCustomSetup && owner === customSetupOwner) {
                          onCustomAdjust(owner, pitIndex, customTapDelta);
                        } else {
                          onPitClick(owner, pitIndex);
                        }
                      }}
                      onContextMenu={(e) => {
                        if (isCustomSetup && owner === customSetupOwner) {
                          e.preventDefault();
                          onCustomAdjust(owner, pitIndex, -1);
                        }
                      }}
                      onMouseEnter={() => isTurnPlayable && onPitHover(owner, pitIndex)}
                      onMouseLeave={() => onPitHover(owner, null)}
                      aria-label={`Pit ${formatPitCoord(owner, pitIndex)}, ${count} seeds${isTurnPlayable ? ', playable' : ''}`}
                      className={`group relative omweso-pit min-h-[44px] rounded-full wood-pit flex items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                        isCustomSetup && owner === customSetupOwner
                          ? 'wood-pit-playable cursor-pointer hover:scale-[1.04]'
                          : isTurnPlayable
                          ? 'wood-pit-playable cursor-pointer hover:scale-[1.04] active:scale-[0.98]'
                          : 'cursor-default'
                      } ${
                        isActiveDrop
                          ? 'ring-2 ring-amber-400 scale-[1.04]'
                          : isCapTarget
                          ? 'ring-2 ring-emerald-400 bg-emerald-950/40'
                          : isHoverCap
                          ? 'ring-2 ring-emerald-400/75'
                          : isHint
                          ? 'ring-2 ring-amber-300'
                          : isLapAnchor
                          ? 'ring-1 ring-amber-300/60'
                          : ''
                      }`}
                    >
                      {renderSeeds(count)}

                      {/* Reverse / Capture micro-marker on playable pit */}
                      {isTurnPlayable && (hasReverse || hasForwardCap) && (
                        <span
                          className={`absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shadow ${
                            hasReverse
                              ? 'bg-orange-500 text-stone-950'
                              : 'bg-emerald-500 text-stone-950'
                          }`}
                          title={hasReverse ? 'Reverse capture available' : 'Capture available'}
                        >
                          {hasReverse ? '↺' : '×'}
                        </span>
                      )}

                      {isHint && (
                        <span className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-300 text-stone-950 flex items-center justify-center shadow">
                          <Sparkles className="w-2.5 h-2.5" />
                        </span>
                      )}

                      {/* Flow guide arrow */}
                      {showFlowGuides && rowIdx === 0 && colIdx > 0 && (
                        <span className="pointer-events-none absolute -left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-amber-200/45">
                          ←
                        </span>
                      )}
                      {showFlowGuides && rowIdx === 1 && colIdx < 7 && (
                        <span className="pointer-events-none absolute -right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-amber-200/45">
                          →
                        </span>
                      )}
                    </button>

                    {/* Numeric seed count etched cleanly below/above pit */}
                    <div className="mt-0.5 flex items-center gap-1">
                      <span
                        className={`text-[10px] sm:text-xs font-mono tabular-nums leading-none ${
                          count === 0
                            ? 'text-amber-100/25'
                            : isTurnPlayable
                            ? 'text-amber-200 font-semibold'
                            : 'text-amber-100/75'
                        }`}
                      >
                        {count}
                      </span>
                      {isCustomSetup && owner === customSetupOwner && count > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCustomAdjust(owner, pitIndex, -1);
                          }}
                          className="text-xs font-mono text-amber-200/80 hover:text-amber-100 min-w-[24px] min-h-[24px] flex items-center justify-center rounded bg-black/35"
                          title="Remove 1 seed"
                        >
                          −
                        </button>
                      )}
                    </div>

                    {/* Reverse vs Forward choice popover */}
                    {pendingReversePit &&
                      pendingReversePit.player === owner &&
                      pendingReversePit.pitIndex === pitIndex && (
                        <div
                          className={`absolute z-30 top-full mt-2 ${popoverAlignClass(colIdx)} bg-[#231914] border border-amber-300/30 rounded-xl p-2 shadow-2xl flex flex-col gap-1.5 min-w-[168px]`}
                          role="dialog"
                          aria-label="Choose sowing direction"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChooseDirection(pendingReversePit.forward);
                            }}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 text-xs font-medium whitespace-nowrap transition-colors"
                          >
                            <span className="flex items-center gap-1.5">
                              <ArrowRight className="w-3.5 h-3.5" />
                              Forward (CCW)
                            </span>
                            {pendingReversePit.forward.preview.capturedTotal > 0 && (
                              <span className="font-mono text-emerald-300">
                                +{pendingReversePit.forward.preview.capturedTotal}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChooseDirection(pendingReversePit.reverse);
                            }}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 text-xs font-medium whitespace-nowrap transition-colors"
                          >
                            <span className="flex items-center gap-1.5">
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reverse Capture
                            </span>
                            <span className="font-mono text-emerald-300">
                              +{pendingReversePit.reverse.preview.capturedTotal}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCancelDirection();
                            }}
                            className="text-[11px] text-stone-400 hover:text-stone-200 py-0.5 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Hinged Folding Center Seam (with brass hinge details matching the physical board photo) */}
        <div className="relative my-2 sm:my-3 flex items-center justify-between px-2 sm:px-6">
          {/* Left brass hinge */}
          <div
            aria-hidden="true"
            className="w-10 sm:w-14 h-2 sm:h-2.5 rounded-sm bg-gradient-to-b from-amber-300/70 via-amber-500/60 to-amber-700/70 border border-amber-200/30 shadow-sm"
          />

          {/* Center seam hairline & live sowing readout */}
          <div className="flex-1 mx-3 flex items-center gap-3">
            <div className="flex-1 h-px bg-black/50 shadow-[0_1px_0_rgba(255,215,175,0.12)]" />
            <div className="text-[10px] sm:text-xs font-mono tabular-nums text-amber-100/80 whitespace-nowrap px-2">
              {isCustomSetup ? (
                <span>Custom Setup · {customRemainingSeeds} seeds left to place</span>
              ) : activeStep ? (
                <span>
                  {activeStep.actor === 'south' ? 'South' : 'North'} · In hand: {activeStep.handCount}
                </span>
              ) : isAIThinking ? (
                <span>North calculating reply…</span>
              ) : (
                <span>
                  {currentTurn === 'south' ? 'South Territory' : 'North Territory'} · Counter-Clockwise
                </span>
              )}
            </div>
            <div className="flex-1 h-px bg-black/50 shadow-[0_1px_0_rgba(255,215,175,0.12)]" />
          </div>

          {/* Right brass hinge */}
          <div
            aria-hidden="true"
            className="w-10 sm:w-14 h-2 sm:h-2.5 rounded-sm bg-gradient-to-b from-amber-300/70 via-amber-500/60 to-amber-700/70 border border-amber-200/30 shadow-sm"
          />
        </div>

        {/* South Territory (Rows 2 & 3) */}
        <div className="space-y-1.5 sm:space-y-2.5">
          {rows.slice(2, 4).map((rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-8 gap-1.5 sm:gap-2.5 lg:gap-3.5">
              {cols.map((colIdx) => {
                const { owner, pitIndex } = gridToPit(rowIdx, colIdx);
                const count = board[owner][pitIndex];
                const pitMoves = getMovesForPit(owner, pitIndex);
                const isTurnPlayable =
                  !isCustomSetup &&
                  !isAnimating &&
                  !isAIThinking &&
                  owner === currentTurn &&
                  pitMoves.length > 0;

                const isActiveDrop =
                  activeStep &&
                  activeStep.pitOwner === owner &&
                  activeStep.pitIndex === pitIndex;

                const isLapAnchor =
                  activeStep &&
                  activeStep.actor === owner &&
                  activeStep.lapStartPit === pitIndex;

                const isCapTarget = isCapturedHighlight(owner, pitIndex);
                const isHoverCap = isHoveredCaptureTarget(owner, pitIndex);
                const isHint =
                  hintMove && hintMove.player === owner && hintMove.pitIndex === pitIndex;
                const hasReverse = pitMoves.some((m) => m.direction === -1);
                const hasForwardCap = pitMoves.some(
                  (m) => m.direction === 1 && m.preview.capturedTotal > 0
                );

                return (
                  <div key={`${rowIdx}-${colIdx}`} className="relative flex flex-col items-center">
                    {/* Reverse vs Forward choice popover above South pit */}
                    {pendingReversePit &&
                      pendingReversePit.player === owner &&
                      pendingReversePit.pitIndex === pitIndex && (
                        <div
                          className={`absolute z-30 bottom-full mb-2 ${popoverAlignClass(colIdx)} bg-[#231914] border border-amber-300/30 rounded-xl p-2 shadow-2xl flex flex-col gap-1.5 min-w-[168px]`}
                          role="dialog"
                          aria-label="Choose sowing direction"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChooseDirection(pendingReversePit.forward);
                            }}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 text-xs font-medium whitespace-nowrap transition-colors"
                          >
                            <span className="flex items-center gap-1.5">
                              <ArrowRight className="w-3.5 h-3.5" />
                              Forward (CCW)
                            </span>
                            {pendingReversePit.forward.preview.capturedTotal > 0 && (
                              <span className="font-mono text-emerald-300">
                                +{pendingReversePit.forward.preview.capturedTotal}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChooseDirection(pendingReversePit.reverse);
                            }}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 text-xs font-medium whitespace-nowrap transition-colors"
                          >
                            <span className="flex items-center gap-1.5">
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reverse Capture
                            </span>
                            <span className="font-mono text-emerald-300">
                              +{pendingReversePit.reverse.preview.capturedTotal}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCancelDirection();
                            }}
                            className="text-[11px] text-stone-400 hover:text-stone-200 py-0.5 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                    <button
                      type="button"
                      disabled={!isTurnPlayable && !(isCustomSetup && owner === customSetupOwner)}
                      onClick={() => {
                        if (isCustomSetup && owner === customSetupOwner) {
                          onCustomAdjust(owner, pitIndex, customTapDelta);
                        } else {
                          onPitClick(owner, pitIndex);
                        }
                      }}
                      onContextMenu={(e) => {
                        if (isCustomSetup && owner === customSetupOwner) {
                          e.preventDefault();
                          onCustomAdjust(owner, pitIndex, -1);
                        }
                      }}
                      onMouseEnter={() => isTurnPlayable && onPitHover(owner, pitIndex)}
                      onMouseLeave={() => onPitHover(owner, null)}
                      aria-label={`Pit ${formatPitCoord(owner, pitIndex)}, ${count} seeds${isTurnPlayable ? ', playable' : ''}`}
                      className={`group relative omweso-pit min-h-[44px] rounded-full wood-pit flex items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                        isCustomSetup && owner === customSetupOwner
                          ? 'wood-pit-playable cursor-pointer hover:scale-[1.04]'
                          : isTurnPlayable
                          ? 'wood-pit-playable cursor-pointer hover:scale-[1.04] active:scale-[0.98]'
                          : 'cursor-default'
                      } ${
                        isActiveDrop
                          ? 'ring-2 ring-amber-400 scale-[1.04]'
                          : isCapTarget
                          ? 'ring-2 ring-emerald-400 bg-emerald-950/40'
                          : isHoverCap
                          ? 'ring-2 ring-emerald-400/75'
                          : isHint
                          ? 'ring-2 ring-amber-300'
                          : isLapAnchor
                          ? 'ring-1 ring-amber-300/60'
                          : ''
                      }`}
                    >
                      {renderSeeds(count)}

                      {isTurnPlayable && (hasReverse || hasForwardCap) && (
                        <span
                          className={`absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shadow ${
                            hasReverse
                              ? 'bg-orange-500 text-stone-950'
                              : 'bg-emerald-500 text-stone-950'
                          }`}
                          title={hasReverse ? 'Reverse capture available' : 'Capture available'}
                        >
                          {hasReverse ? '↺' : '×'}
                        </span>
                      )}

                      {isHint && (
                        <span className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-300 text-stone-950 flex items-center justify-center shadow">
                          <Sparkles className="w-2.5 h-2.5" />
                        </span>
                      )}

                      {/* Flow guide arrows */}
                      {showFlowGuides && rowIdx === 2 && colIdx > 0 && (
                        <span className="pointer-events-none absolute -left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-amber-200/45">
                          ←
                        </span>
                      )}
                      {showFlowGuides && rowIdx === 3 && colIdx < 7 && (
                        <span className="pointer-events-none absolute -right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-amber-200/45">
                          →
                        </span>
                      )}
                    </button>

                    <div className="mt-0.5 flex items-center gap-1">
                      <span
                        className={`text-[10px] sm:text-xs font-mono tabular-nums leading-none ${
                          count === 0
                            ? 'text-amber-100/25'
                            : isTurnPlayable
                            ? 'text-amber-200 font-semibold'
                            : 'text-amber-100/75'
                        }`}
                      >
                        {count}
                      </span>
                      {isCustomSetup && owner === customSetupOwner && count > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCustomAdjust(owner, pitIndex, -1);
                          }}
                          className="text-xs font-mono text-amber-200/80 hover:text-amber-100 min-w-[24px] min-h-[24px] flex items-center justify-center rounded bg-black/35"
                          title="Remove 1 seed"
                        >
                          −
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Bottom column coordinates + inner/outer legend */}
        <div className="mt-2.5 pt-2 border-t border-amber-200/10 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-amber-100/55">
          <span>
            Four leftmost pits (A–B South · G–H North): eligible for reverse direct capture
          </span>
          <span className="font-mono tabular-nums">
            × Forward capture · ↺ Reverse capture
          </span>
        </div>
      </div>
    </div>
  );
};
