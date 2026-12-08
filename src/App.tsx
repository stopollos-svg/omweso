import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AIDifficulty,
  BoardState,
  GameMode,
  MoveOption,
  MoveStep,
  OpeningPreset,
  Player,
  WinType,
  chooseAIMove,
  cloneBoard,
  countSeeds,
  createInitialBoard,
  createRandomAIKyeso,
  formatPitCoord,
  getBestHintMove,
  getLegalMoves,
  getOpponent,
  simulateMove,
} from './engine/omweso';
import { OmwesoBoard } from './components/OmwesoBoard';
import { RulesAndHeritage } from './components/RulesAndHeritage';
import { LandscapeGuard } from './components/LandscapeGuard';
import { omwesoAudio } from './utils/sound';
import {
  Compass,
  Lightbulb,
  Maximize2,
  Minimize2,
  RotateCcw,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

type SowingSpeed = 'fast' | 'normal' | 'study' | 'instant';
type SettingsTab = 'settings' | 'log' | 'rules';

interface HistoryEntry {
  turnNumber: number;
  player: Player;
  notation: string;
  laps: number;
  captured: number;
  boardBefore: BoardState;
  capturesBefore: { south: number; north: number };
  captureTurnsBefore: { south: number; north: number };
}

const SPEED_MS: Record<SowingSpeed, number> = {
  instant: 0,
  fast: 110,
  normal: 230,
  study: 460,
};

export default function App() {
  const [gameMode, setGameMode] = useState<GameMode>('ai');
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('master');
  const [openingPreset, setOpeningPreset] = useState<OpeningPreset>('balanced');
  const [speed, setSpeed] = useState<SowingSpeed>('normal');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showFlowGuides, setShowFlowGuides] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('settings');

  const [board, setBoard] = useState<BoardState>(() => createInitialBoard('balanced'));
  const [currentTurn, setCurrentTurn] = useState<Player>('south');
  const [captures, setCaptures] = useState<{ south: number; north: number }>({
    south: 0,
    north: 0,
  });
  const [captureTurns, setCaptureTurns] = useState<{ south: number; north: number }>({
    south: 0,
    north: 0,
  });
  const [akakyalaEnabled, setAkakyalaEnabled] = useState<boolean>(false);
  const [moveLog, setMoveLog] = useState<HistoryEntry[]>([]);

  const [isCustomSetup, setIsCustomSetup] = useState<boolean>(false);
  const [customSetupOwner, setCustomSetupOwner] = useState<Player>('south');
  const [customTapDelta, setCustomTapDelta] = useState<1 | -1>(1);
  const [isAnimating, setIsAnimating] = useState<boolean>(false);
  const [isAIThinking, setIsAIThinking] = useState<boolean>(false);
  const [activeStep, setActiveStep] = useState<MoveStep | null>(null);
  const [hoveredPit, setHoveredPit] = useState<{ owner: Player; pitIndex: number } | null>(null);
  const [hintMove, setHintMove] = useState<MoveOption | null>(null);
  const [pendingReversePit, setPendingReversePit] = useState<{
    player: Player;
    pitIndex: number;
    forward: MoveOption;
    reverse: MoveOption;
  } | null>(null);

  const [gameOver, setGameOver] = useState<{
    winner: Player | null;
    winType: WinType;
  } | null>(null);
  const [gameOverModalDismissed, setGameOverModalDismissed] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  useEffect(() => {
    omwesoAudio.enabled = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!pendingReversePit && !settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingReversePit) setPendingReversePit(null);
        else if (settingsOpen) setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingReversePit, settingsOpen]);

  const legalMoves = useMemo(() => {
    if (gameOver || isCustomSetup) return [];
    return getLegalMoves(board, currentTurn, false);
  }, [board, currentTurn, gameOver, isCustomSetup]);

  const hoveredMove = useMemo(() => {
    if (!hoveredPit) return null;
    const matches = legalMoves.filter(
      (m) => m.player === hoveredPit.owner && m.pitIndex === hoveredPit.pitIndex
    );
    if (matches.length === 0) return null;
    return matches.find((m) => m.preview.capturedTotal > 0) ?? matches[0];
  }, [hoveredPit, legalMoves]);

  const southTotal = useMemo(() => countSeeds(board.south), [board.south]);
  const northTotal = useMemo(() => countSeeds(board.north), [board.north]);
  const southPlayable = useMemo(
    () => board.south.filter((c) => c >= 2).length,
    [board.south]
  );
  const northPlayable = useMemo(
    () => board.north.filter((c) => c >= 2).length,
    [board.north]
  );
  const customRemainingSeeds = Math.max(
    0,
    32 - (customSetupOwner === 'south' ? southTotal : northTotal)
  );

  // Safety check: if active player has zero legal moves (no pit >= 2 seeds), opponent wins
  useEffect(() => {
    if (isCustomSetup || isAnimating || gameOver) return;
    if (legalMoves.length === 0) {
      setGameOver({ winner: getOpponent(currentTurn), winType: 'NO_MOVES' });
      omwesoAudio.playVictory();
    }
  }, [currentTurn, gameOver, isAnimating, isCustomSetup, legalMoves.length]);

  const startNewMatch = useCallback(
    (presetOverride?: OpeningPreset, modeOverride?: GameMode) => {
      clearAllTimers();
      const targetPreset = presetOverride ?? openingPreset;
      const targetMode = modeOverride ?? gameMode;
      if (presetOverride) setOpeningPreset(presetOverride);
      if (modeOverride) setGameMode(modeOverride);

      const initial = createInitialBoard(targetPreset);
      if (targetPreset === 'custom' && targetMode === 'ai') {
        initial.north = createRandomAIKyeso();
      }

      setBoard(initial);
      setCurrentTurn('south');
      setCaptures({ south: 0, north: 0 });
      setCaptureTurns({ south: 0, north: 0 });
      setMoveLog([]);
      setIsAnimating(false);
      setIsAIThinking(false);
      setActiveStep(null);
      setHoveredPit(null);
      setHintMove(null);
      setPendingReversePit(null);
      setGameOver(null);
      setGameOverModalDismissed(false);
      setIsCustomSetup(targetPreset === 'custom');
      setCustomSetupOwner('south');
    },
    [clearAllTimers, gameMode, openingPreset]
  );

  const executeMove = useCallback(
    (option: MoveOption) => {
      clearAllTimers();
      setPendingReversePit(null);
      setHintMove(null);
      setHoveredPit(null);

      const boardSnapshot = cloneBoard(board);
      const capturesSnapshot = { ...captures };
      const captureTurnsSnapshot = { ...captureTurns };
      const result = simulateMove(board, option.player, option.pitIndex, option.direction, true);
      if (!result.valid) return;

      const finishMove = () => {
        setBoard(result.finalBoard);
        setActiveStep(null);
        setIsAnimating(false);

        setCaptures((prev) => ({
          ...prev,
          [option.player]: prev[option.player] + result.capturedTotal,
        }));

        const nextCaptureTurns = {
          ...captureTurnsSnapshot,
          [option.player]:
            captureTurnsSnapshot[option.player] + (result.capturedTotal > 0 ? 1 : 0),
        };
        setCaptureTurns(nextCaptureTurns);

        setMoveLog((prev) => [
          {
            turnNumber: prev.length + 1,
            player: option.player,
            notation: result.notation,
            laps: result.laps,
            captured: result.capturedTotal,
            boardBefore: boardSnapshot,
            capturesBefore: capturesSnapshot,
            captureTurnsBefore: captureTurnsSnapshot,
          },
          ...prev,
        ]);

        const opp = getOpponent(option.player);
        const akakyalaWin =
          akakyalaEnabled &&
          result.capturedTotal > 0 &&
          nextCaptureTurns[option.player] >= 2 &&
          nextCaptureTurns[opp] === 0;

        if (result.winType) {
          setGameOver({ winner: result.winner, winType: result.winType });
          omwesoAudio.playVictory();
        } else if (akakyalaWin) {
          setGameOver({ winner: option.player, winType: 'AKAKYALA' });
          omwesoAudio.playVictory();
        } else {
          setCurrentTurn(opp);
        }
      };

      const stepMs = SPEED_MS[speed];
      if (stepMs === 0 || result.steps.length === 0) {
        if (result.capturedTotal > 0) omwesoAudio.playCapture();
        else omwesoAudio.playSeedDrop();
        finishMove();
        return;
      }

      setIsAnimating(true);
      result.steps.forEach((step, idx) => {
        const delay = idx * stepMs;
        const tId = window.setTimeout(() => {
          setBoard(step.board);
          setActiveStep(step);

          if (step.type === 'PICKUP' || step.type === 'RELAY_PICKUP') {
            omwesoAudio.playPickup();
          } else if (step.type === 'DROP') {
            omwesoAudio.playSeedDrop(idx % 5);
          } else if (step.type === 'CAPTURE') {
            omwesoAudio.playCapture();
          }

          if (idx === result.steps.length - 1) {
            const endTimer = window.setTimeout(finishMove, Math.min(260, stepMs + 80));
            timersRef.current.push(endTimer);
          }
        }, delay);
        timersRef.current.push(tId);
      });
    },
    [akakyalaEnabled, board, captureTurns, captures, clearAllTimers, speed]
  );

  // Trigger AI move automatically when it's North's turn in 'ai' mode
  useEffect(() => {
    if (
      gameMode !== 'ai' ||
      currentTurn !== 'north' ||
      isAnimating ||
      isCustomSetup ||
      gameOver
    ) {
      return;
    }

    setIsAIThinking(true);
    const thinkTimer = window.setTimeout(() => {
      const aiMove = chooseAIMove(board, 'north', aiDifficulty);
      setIsAIThinking(false);
      if (aiMove) {
        executeMove(aiMove);
      } else {
        setGameOver({ winner: 'south', winType: 'NO_MOVES' });
      }
    }, 550);

    timersRef.current.push(thinkTimer);
    return () => window.clearTimeout(thinkTimer);
  }, [aiDifficulty, board, currentTurn, executeMove, gameMode, gameOver, isAnimating, isCustomSetup]);

  const handlePitClick = (owner: Player, pitIndex: number) => {
    omwesoAudio.unlock();
    if (isAnimating || isAIThinking || gameOver || isCustomSetup) return;
    if (owner !== currentTurn) return;
    if (gameMode === 'ai' && currentTurn === 'north') return;

    const options = legalMoves.filter(
      (m) => m.player === owner && m.pitIndex === pitIndex
    );
    if (options.length === 0) return;

    const forward = options.find((m) => m.direction === 1);
    const reverse = options.find((m) => m.direction === -1);

    if (forward && reverse) {
      setPendingReversePit({ player: owner, pitIndex, forward, reverse });
      return;
    }

    executeMove(options[0]);
  };

  const handlePitHover = (owner: Player, pitIndex: number | null) => {
    if (pitIndex === null) {
      setHoveredPit(null);
      return;
    }
    setHoveredPit({ owner, pitIndex });
  };

  const handleUndo = () => {
    if (isAnimating || isAIThinking || moveLog.length === 0) return;
    clearAllTimers();

    let stepsBack = 1;
    if (gameMode === 'ai' && moveLog[0].player === 'north' && moveLog.length >= 2) {
      stepsBack = 2;
    }

    const targetEntry = moveLog[stepsBack - 1];
    setBoard(cloneBoard(targetEntry.boardBefore));
    setCaptures({ ...targetEntry.capturesBefore });
    setCaptureTurns({ ...targetEntry.captureTurnsBefore });
    setCurrentTurn(targetEntry.player);
    setMoveLog((prev) => prev.slice(stepsBack));
    setGameOver(null);
    setGameOverModalDismissed(false);
    setActiveStep(null);
    setPendingReversePit(null);
    setHintMove(null);
    setSettingsOpen(false);
  };

  const handleHint = () => {
    if (isAnimating || isAIThinking || gameOver || isCustomSetup) return;
    const best = getBestHintMove(board, currentTurn);
    setHintMove(best);
    setSettingsOpen(false);
  };

  const handleCustomAdjust = (owner: Player, pitIndex: number, delta: number) => {
    if (!isCustomSetup || owner !== customSetupOwner) return;
    setBoard((prev) => {
      const nextSide = [...prev[owner]];
      const currentVal = nextSide[pitIndex];
      const remaining = 32 - countSeeds(nextSide);
      if (delta > 0 && remaining > 0) {
        nextSide[pitIndex] = currentVal + 1;
        omwesoAudio.playSeedDrop();
      } else if (delta < 0 && currentVal > 0) {
        nextSide[pitIndex] = currentVal - 1;
        omwesoAudio.playPickup();
      }
      return { ...prev, [owner]: nextSide };
    });
  };

  const handleAutoFillCustom = () => {
    setBoard((prev) => {
      const nextSide = [...prev[customSetupOwner]];
      let remaining = 32 - countSeeds(nextSide);
      let i = 0;
      while (remaining > 0) {
        nextSide[i % 16] += 1;
        remaining -= 1;
        i += 1;
      }
      return { ...prev, [customSetupOwner]: nextSide };
    });
  };

  const handleClearCustom = () => {
    setBoard((prev) => ({ ...prev, [customSetupOwner]: new Array(16).fill(0) }));
  };

  const handleConfirmCustomPhase = () => {
    if (customRemainingSeeds > 0) return;
    if (gameMode === 'local' && customSetupOwner === 'south') {
      setCustomSetupOwner('north');
      return;
    }
    setIsCustomSetup(false);
  };

  const winReasonLabel = (winType: WinType): string => {
    if (winType === 'EMITWE_EBIRI') {
      return 'Emitwe-Ebiri — Captured both opponent end columns';
    }
    if (winType === 'AKAKYALA') {
      return 'Akakyala — Two capturing turns before opponent’s first capture';
    }
    if (winType === 'NO_MOVES') {
      return 'Opponent has no legal moves remaining (all pits < 2 seeds)';
    }
    return 'Endless relay cycle detected (Okunaga draw)';
  };

  const playerLabel = (p: Player) => {
    if (gameMode === 'ai') return p === 'south' ? 'You (South)' : 'Opponent AI (North)';
    return p === 'south' ? 'Player 1 (South)' : 'Player 2 (North)';
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        if (orientation && typeof orientation.lock === 'function') {
          await orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on unsupported platforms
    }
  };

  return (
    <LandscapeGuard>
      <div className="omweso-board-only min-h-dvh w-full flex flex-col items-center justify-center p-2 sm:p-4 lg:p-6 relative text-[#F5EDE3]">
        {/* Single Red Settings Icon Button */}
        <button
          type="button"
          onClick={() => {
            omwesoAudio.unlock();
            setSettingsOpen(true);
          }}
          aria-label="Open game settings"
          title="Game Settings"
          className="fixed top-2.5 right-2.5 sm:top-4 sm:right-4 z-40 w-11 h-11 rounded-full bg-[#DC2626] hover:bg-[#EF4444] text-white shadow-lg flex items-center justify-center transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
        >
          <SlidersHorizontal className="w-5 h-5" />
        </button>

        <div className="w-full max-w-7xl mx-auto">
          {/* Custom Opening Setup Action Strip (shown only during custom setup) */}
          {isCustomSetup && (
            <div className="mb-3 p-3 sm:p-4 rounded-xl bg-[#241A14] border border-amber-400/25 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[#F5EDE3]">
                <span className="font-semibold text-amber-300">
                  Custom Setup ({customSetupOwner === 'south' ? 'South' : 'North'}):
                </span>{' '}
                Tap any {customSetupOwner === 'south' ? 'South' : 'North'} pit to{' '}
                {customTapDelta === 1 ? 'add' : 'remove'} a seed.{' '}
                <span className="font-mono tabular-nums text-amber-200">
                  {customRemainingSeeds} remaining
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center p-0.5 rounded-lg bg-[#19120D] border border-amber-100/10">
                  <button
                    type="button"
                    onClick={() => setCustomTapDelta(1)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      customTapDelta === 1
                        ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                        : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                    }`}
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomTapDelta(-1)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      customTapDelta === -1
                        ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                        : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                    }`}
                  >
                    − Remove
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAutoFillCustom}
                  className="px-3 py-2 rounded-lg bg-[#36271E] hover:bg-[#463327] text-xs font-medium text-[#F5EDE3] whitespace-nowrap transition-colors"
                >
                  Auto-Fill
                </button>
                <button
                  type="button"
                  onClick={handleClearCustom}
                  className="px-3 py-2 rounded-lg bg-[#36271E] hover:bg-[#463327] text-xs font-medium text-[#C7B8A5] whitespace-nowrap transition-colors"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={
                    customRemainingSeeds > 0 ||
                    (customSetupOwner === 'south' ? southPlayable === 0 : northPlayable === 0)
                  }
                  onClick={handleConfirmCustomPhase}
                  className="px-4 py-2 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] disabled:opacity-40 disabled:cursor-not-allowed text-[#16110E] text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  {gameMode === 'local' && customSetupOwner === 'south'
                    ? 'Confirm South → North'
                    : 'Begin Match'}
                </button>
              </div>
            </div>
          )}

          {/* Board Only Primary Display */}
          <OmwesoBoard
            board={board}
            currentTurn={currentTurn}
            isAnimating={isAnimating}
            isAIThinking={isAIThinking}
            activeStep={activeStep}
            legalMoves={legalMoves}
            hoveredMove={hoveredMove}
            hintMove={hintMove}
            pendingReversePit={pendingReversePit}
            isCustomSetup={isCustomSetup}
            customSetupOwner={customSetupOwner}
            customRemainingSeeds={customRemainingSeeds}
            customTapDelta={customTapDelta}
            showFlowGuides={showFlowGuides}
            onPitClick={handlePitClick}
            onPitHover={handlePitHover}
            onChooseDirection={executeMove}
            onCancelDirection={() => setPendingReversePit(null)}
            onCustomAdjust={handleCustomAdjust}
          />

          {/* Compact inline Game Over action if user dismissed the modal to inspect the board */}
          {gameOver && gameOverModalDismissed && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm">
              <span className="font-semibold text-emerald-300">
                Game Over ·{' '}
                {gameOver.winner
                  ? `${playerLabel(gameOver.winner)} Wins (${southTotal} – ${northTotal})`
                  : 'Match Drawn'}
              </span>
              <button
                type="button"
                onClick={() => startNewMatch()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] text-[#16110E] text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Start New
              </button>
            </div>
          )}
        </div>

        {/* Settings, Move Log & Rules Drawer/Modal triggered by the Red Icon */}
        {settingsOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Game Settings and Menu"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl bg-[#1B1410] border border-amber-200/20 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Bar */}
              <div className="px-4 sm:px-6 py-3.5 border-b border-amber-100/10 flex flex-wrap items-center justify-between gap-3 bg-[#16110E]">
                <div className="flex items-baseline gap-3">
                  <h2 className="font-display text-xl font-semibold text-[#F5EDE3]">
                    Omweso
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-[#C7B8A5]">
                    South {southTotal} ({captures.south} cap) · North {northTotal} ({captures.north} cap)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      omwesoAudio.unlock();
                      startNewMatch();
                      setSettingsOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] text-[#16110E] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    New Match
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close settings"
                    className="w-9 h-9 rounded-lg bg-[#271D17] hover:bg-[#35271F] text-[#F5EDE3] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Navigation Tabs */}
              <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-amber-100/10 bg-[#18120E] flex items-center gap-2">
                {[
                  { id: 'settings', label: 'Settings & Controls' },
                  { id: 'log', label: `Move Log (${moveLog.length})` },
                  { id: 'rules', label: 'Rules & Board Craft' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSettingsTab(tab.id as SettingsTab)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      settingsTab === tab.id
                        ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                        : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                {settingsTab === 'settings' && (
                  <div className="space-y-6">
                    {/* Quick Match Actions */}
                    <div>
                      <p className="text-xs font-mono text-amber-300/80 mb-2.5">
                        Match Actions
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={handleHint}
                          disabled={isAnimating || isAIThinking || !!gameOver || isCustomSetup}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#261B15] hover:bg-[#33241C] disabled:opacity-40 border border-amber-100/10 text-xs font-medium text-[#F5EDE3] whitespace-nowrap transition-colors"
                        >
                          <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                          Show Hint
                        </button>

                        <button
                          type="button"
                          onClick={handleUndo}
                          disabled={isAnimating || isAIThinking || moveLog.length === 0}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#261B15] hover:bg-[#33241C] disabled:opacity-40 border border-amber-100/10 text-xs font-medium text-[#F5EDE3] whitespace-nowrap transition-colors"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          Undo Turn
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowFlowGuides((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                            showFlowGuides
                              ? 'bg-[#6E3E1E] border-amber-400/30 text-[#F5EDE3]'
                              : 'bg-[#261B15] hover:bg-[#33241C] border-amber-100/10 text-[#C7B8A5]'
                          }`}
                        >
                          <Compass className="w-3.5 h-3.5" />
                          Flow Arrows {showFlowGuides ? 'On' : 'Off'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setSoundEnabled((s) => !s)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#261B15] hover:bg-[#33241C] border border-amber-100/10 text-xs font-medium text-[#C7B8A5] whitespace-nowrap transition-colors"
                        >
                          {soundEnabled ? (
                            <Volume2 className="w-3.5 h-3.5 text-amber-300" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5" />
                          )}
                          {soundEnabled ? 'Sound On' : 'Muted'}
                        </button>

                        <button
                          type="button"
                          onClick={toggleFullscreen}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#261B15] hover:bg-[#33241C] border border-amber-100/10 text-xs font-medium text-[#C7B8A5] whitespace-nowrap transition-colors"
                        >
                          {isFullscreen ? (
                            <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
                          ) : (
                            <Maximize2 className="w-3.5 h-3.5" />
                          )}
                          {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setAkakyalaEnabled((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                            akakyalaEnabled
                              ? 'bg-[#6E3E1E] border-amber-400/30 text-[#F5EDE3]'
                              : 'bg-[#261B15] hover:bg-[#33241C] border-amber-100/10 text-[#C7B8A5]'
                          }`}
                          title="Tournament knockout: win if you capture twice before your opponent captures once"
                        >
                          Akakyala {akakyalaEnabled ? 'On' : 'Off'}
                        </button>
                      </div>
                    </div>

                    {/* Game Mode & AI Difficulty */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-amber-100/10">
                      <div>
                        <p className="text-xs font-mono text-amber-300/80 mb-2">
                          Players
                        </p>
                        <div className="inline-flex items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10">
                          <button
                            type="button"
                            onClick={() => startNewMatch(undefined, 'ai')}
                            className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                              gameMode === 'ai'
                                ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                                : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                            }`}
                          >
                            Vs AI
                          </button>
                          <button
                            type="button"
                            onClick={() => startNewMatch(undefined, 'local')}
                            className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                              gameMode === 'local'
                                ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                                : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                            }`}
                          >
                            2 Players Local
                          </button>
                        </div>
                      </div>

                      {gameMode === 'ai' && (
                        <div>
                          <p className="text-xs font-mono text-amber-300/80 mb-2">
                            AI Strength
                          </p>
                          <div className="inline-flex items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10">
                            {(['apprentice', 'master', 'grandmaster'] as AIDifficulty[]).map((level) => (
                              <button
                                key={level}
                                type="button"
                                onClick={() => setAiDifficulty(level)}
                                className={`px-3 py-2 rounded-md text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                                  aiDifficulty === level
                                    ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                                    : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                                }`}
                              >
                                {level}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Opening Layout & Sowing Pace */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-amber-100/10">
                      <div>
                        <p className="text-xs font-mono text-amber-300/80 mb-2">
                          Opening Seed Layout (Kyeso)
                        </p>
                        <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10">
                          {[
                            { id: 'balanced', label: '2 Per Pit' },
                            { id: 'outer_fours', label: 'Outer 4s' },
                            { id: 'ntale', label: 'Ntale' },
                            { id: 'custom', label: 'Custom' },
                          ].map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                startNewMatch(item.id as OpeningPreset);
                                setSettingsOpen(false);
                              }}
                              className={`px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                                openingPreset === item.id
                                  ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                                  : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-mono text-amber-300/80 mb-2">
                          Sowing Animation Pace
                        </p>
                        <div className="inline-flex items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10">
                          {(['instant', 'fast', 'normal', 'study'] as SowingSpeed[]).map((sp) => (
                            <button
                              key={sp}
                              type="button"
                              onClick={() => setSpeed(sp)}
                              className={`px-3 py-2 rounded-md text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                                speed === sp
                                  ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                                  : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                              }`}
                            >
                              {sp}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Current Status Readout */}
                    <div className="pt-4 border-t border-amber-100/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#C7B8A5]">
                      <span>
                        Turn: <strong className="text-[#F5EDE3]">{playerLabel(currentTurn)}</strong>
                      </span>
                      <span className="font-mono tabular-nums">
                        Playable pits — South: {southPlayable} · North: {northPlayable}
                      </span>
                    </div>
                  </div>
                )}

                {settingsTab === 'log' && (
                  <div className="rounded-xl bg-[#16100C] border border-amber-100/10 overflow-hidden">
                    {moveLog.length === 0 ? (
                      <div className="p-6 text-sm text-[#C7B8A5]">
                        No moves played yet. Select any pit in your South territory containing 2 or more seeds to begin sowing counter-clockwise.
                      </div>
                    ) : (
                      <div className="max-h-[55dvh] overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-amber-100/10 bg-[#140F0C] text-[#C7B8A5]">
                            <tr>
                              <th className="py-2.5 px-4 font-medium">Turn</th>
                              <th className="py-2.5 px-4 font-medium">Player</th>
                              <th className="py-2.5 px-4 font-medium">Move</th>
                              <th className="py-2.5 px-4 font-medium">Relay Laps</th>
                              <th className="py-2.5 px-4 font-medium">Captured</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-amber-100/5 font-mono tabular-nums">
                            {moveLog.map((entry) => (
                              <tr key={entry.turnNumber} className="hover:bg-white/[0.02]">
                                <td className="py-2 px-4 text-[#C7B8A5]">{entry.turnNumber}</td>
                                <td className="py-2 px-4 font-sans text-[#F5EDE3]">
                                  {entry.player === 'south' ? 'South' : 'North'}
                                </td>
                                <td className="py-2 px-4 text-amber-200">{entry.notation}</td>
                                <td className="py-2 px-4 text-[#C7B8A5]">{entry.laps}</td>
                                <td className="py-2 px-4 text-emerald-300">
                                  {entry.captured > 0 ? `+${entry.captured}` : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {settingsTab === 'rules' && <RulesAndHeritage compact />}
              </div>
            </div>
          </div>
        )}

        {/* Game Over Modal */}
        {gameOver && !gameOverModalDismissed && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="game-over-title"
          >
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#211813] border border-amber-300/30 p-5 sm:p-6 shadow-2xl text-center">
              <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mb-3">
                <Trophy className="w-6 h-6 text-amber-300" />
              </div>

              <h2
                id="game-over-title"
                className="font-display text-2xl sm:text-3xl font-semibold text-[#F5EDE3] tracking-tight"
              >
                Game Over
              </h2>

              <p className="mt-1.5 text-base font-medium text-amber-200">
                {gameOver.winner
                  ? `${playerLabel(gameOver.winner)} Wins`
                  : 'Match Drawn'}
              </p>

              <p className="mt-2 text-xs sm:text-sm text-[#C7B8A5] font-mono tabular-nums">
                {winReasonLabel(gameOver.winType)}
              </p>

              <div className="mt-4 py-2.5 px-4 rounded-xl bg-[#16100C] border border-amber-100/10 flex items-center justify-center gap-6 text-xs sm:text-sm font-mono tabular-nums text-[#F5EDE3]">
                <span>South: {southTotal} seeds</span>
                <span aria-hidden="true" className="text-amber-200/40">·</span>
                <span>North: {northTotal} seeds</span>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    omwesoAudio.unlock();
                    startNewMatch();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] text-[#16110E] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <RotateCcw className="w-4 h-4" />
                  Start New
                </button>

                <button
                  type="button"
                  onClick={() => setGameOverModalDismissed(true)}
                  className="px-4 py-2.5 rounded-lg bg-[#32241B] hover:bg-[#3F2E23] text-xs font-medium text-[#C7B8A5] hover:text-[#F5EDE3] whitespace-nowrap transition-colors cursor-pointer"
                >
                  View Board
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </LandscapeGuard>
  );
}
