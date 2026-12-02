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
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

type SowingSpeed = 'fast' | 'normal' | 'study' | 'instant';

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
  const [boardOnly, setBoardOnly] = useState<boolean>(false);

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
    if (!pendingReversePit && !boardOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingReversePit) setPendingReversePit(null);
        else if (boardOnly) setBoardOnly(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingReversePit, boardOnly]);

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
    // Prefer showing capture option if available on hover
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

    // In Vs AI mode, undo back to the player's last turn if AI just moved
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
  };

  const handleHint = () => {
    if (isAnimating || isAIThinking || gameOver || isCustomSetup) return;
    const best = getBestHintMove(board, currentTurn);
    setHintMove(best);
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

  const gameOverOverlay = gameOver && !gameOverModalDismissed && (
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
  );

  if (boardOnly) {
    return (
      <LandscapeGuard>
        <div className="omweso-board-only min-h-dvh w-full flex flex-col items-center justify-center p-2 sm:p-4 lg:p-6 relative text-[#F5EDE3]">
          <button
            type="button"
            onClick={() => setBoardOnly(false)}
            className="fixed top-3 right-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#241A14]/90 hover:bg-[#36271E] border border-amber-200/20 text-xs font-medium text-[#F5EDE3] shadow-lg backdrop-blur-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <X className="w-3.5 h-3.5" />
            Exit Board Only
          </button>

          <div className="w-full max-w-7xl mx-auto">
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

            {gameOver && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm">
                <span className="font-semibold text-emerald-300">
                  Game Over ·{' '}
                  {gameOver.winner
                    ? `${playerLabel(gameOver.winner)} wins (${southTotal} – ${northTotal})`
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
          {gameOverOverlay}
        </div>
      </LandscapeGuard>
    );
  }

  return (
    <LandscapeGuard>
    <div className="min-h-dvh flex flex-col text-[#F5EDE3]">
      {/* Strict 3-Zone Single-Row Top Bar */}
      <header className="border-b border-amber-100/10 bg-[#16110E]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#play-board"
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#F5EDE3] whitespace-nowrap shrink-0"
          >
            Omweso
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#C7B8A5]">
            <a
              href="#play-board"
              className="hover:text-[#F5EDE3] transition-colors whitespace-nowrap shrink-0"
            >
              Play Board
            </a>
            <a
              href="#move-log"
              className="hover:text-[#F5EDE3] transition-colors whitespace-nowrap shrink-0"
            >
              Move Log
            </a>
            <a
              href="#rules-guide"
              className="hover:text-[#F5EDE3] transition-colors whitespace-nowrap shrink-0"
            >
              Rules & Tactics
            </a>
            <a
              href="#video-heritage"
              className="hover:text-[#F5EDE3] transition-colors whitespace-nowrap shrink-0"
            >
              Board Craft
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                omwesoAudio.unlock();
                startNewMatch();
              }}
              className="px-4 py-2 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] text-[#16110E] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              New Match
            </button>
          </div>
        </div>
      </header>

      <main id="play-board" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-2.5 sm:py-5">
        {/* Match Title & Compact Mode / Setup Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4 mb-2.5 sm:mb-4">
          <div className="hidden [@media(min-height:540px)]:block">
            <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-semibold tracking-tight text-[#F5EDE3] text-balance">
              Traditional Four-Row Mancala
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-[#C7B8A5] hidden lg:block">
              64 empiki seeds · Counter-clockwise multi-lap sowing · Inner-row column capture
            </p>
          </div>

          {/* Interactive Game Configuration Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Mode Switch */}
            <div
              className="flex items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10"
              role="group"
              aria-label="Game mode"
            >
              <button
                type="button"
                onClick={() => startNewMatch(undefined, 'ai')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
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
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  gameMode === 'local'
                    ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                    : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                }`}
              >
                2 Players
              </button>
            </div>

            {/* AI Difficulty */}
            {gameMode === 'ai' && (
              <div
                className="flex items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10"
                role="group"
                aria-label="AI difficulty"
              >
                {(['apprentice', 'master', 'grandmaster'] as AIDifficulty[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setAiDifficulty(level)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                      aiDifficulty === level
                        ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                        : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            )}

            {/* Opening Preset */}
            <div
              className="flex items-center p-1 rounded-lg bg-[#221914] border border-amber-100/10"
              role="group"
              aria-label="Opening layout"
            >
              {[
                { id: 'balanced', label: '2 Per Pit' },
                { id: 'outer_fours', label: 'Outer 4s' },
                { id: 'ntale', label: 'Ntale' },
                { id: 'custom', label: 'Custom' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => startNewMatch(item.id as OpeningPreset)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    openingPreset === item.id
                      ? 'bg-[#6E3E1E] text-[#F5EDE3]'
                      : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Red Board-Only Button */}
            <button
              type="button"
              onClick={() => {
                omwesoAudio.unlock();
                setBoardOnly(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
            >
              Board Only
            </button>
          </div>
        </div>

        {/* Custom Opening Setup Action Strip */}
        {isCustomSetup && (
          <div className="mb-5 p-4 rounded-xl bg-[#241A14] border border-amber-400/25 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="text-sm text-[#F5EDE3]">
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

        {/* Territory HUD & Live Tactical Status */}
        <div className="mb-2 sm:mb-3 grid grid-cols-3 gap-2 sm:gap-3 items-center px-1">
          {/* North Summary */}
          <div
            className={`flex flex-wrap items-center justify-start gap-x-3 gap-y-0.5 text-xs sm:text-sm ${
              currentTurn === 'north' && !gameOver ? 'text-[#F5EDE3]' : 'text-[#C7B8A5]'
            }`}
          >
            <span className="font-semibold whitespace-nowrap">
              {gameMode === 'ai' ? 'North · AI' : 'North · P2'}
            </span>
            <span className="font-mono text-[11px] sm:text-xs tabular-nums text-amber-200/80 whitespace-nowrap">
              {northTotal} seeds <span className="hidden lg:inline">· {northPlayable} playable</span> · {captures.north} cap
            </span>
          </div>

          {/* Center Turn / Hover / Step Readout */}
          <div className="text-center text-[11px] sm:text-sm font-medium text-amber-200 truncate">
            {gameOver ? (
              <span className="text-emerald-300 font-semibold">
                {gameOver.winner
                  ? `${playerLabel(gameOver.winner)} wins (${
                      gameOver.winType === 'EMITWE_EBIRI'
                        ? 'Emitwe-Ebiri'
                        : gameOver.winType === 'AKAKYALA'
                        ? 'Akakyala'
                        : 'No moves'
                    })`
                  : 'Draw by infinite relay cycle'}
              </span>
            ) : activeStep ? (
              <span>{activeStep.message}</span>
            ) : hoveredMove ? (
              <span className="font-mono text-xs tabular-nums text-emerald-300">
                {formatPitCoord(hoveredMove.player, hoveredMove.pitIndex)}
                {hoveredMove.direction === -1 ? ' ↺' : ''} · {hoveredMove.preview.laps}{' '}
                {hoveredMove.preview.laps === 1 ? 'lap' : 'laps'}
                {hoveredMove.preview.capturedTotal > 0
                  ? ` · Captures ${hoveredMove.preview.capturedTotal}`
                  : ''}
              </span>
            ) : hintMove ? (
              <span className="text-amber-300">
                Suggested: {formatPitCoord(hintMove.player, hintMove.pitIndex)}
                {hintMove.direction === -1 ? ' (Reverse Capture)' : ''}
                {hintMove.preview.capturedTotal > 0
                  ? ` — captures ${hintMove.preview.capturedTotal}`
                  : ` — ${hintMove.preview.laps}-lap relay`}
              </span>
            ) : isAIThinking ? (
              <span>North AI is thinking…</span>
            ) : (
              <span>
                {playerLabel(currentTurn)} to move
              </span>
            )}
          </div>

          {/* South Summary */}
          <div
            className={`flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-xs sm:text-sm ${
              currentTurn === 'south' && !gameOver ? 'text-[#F5EDE3]' : 'text-[#C7B8A5]'
            }`}
          >
            <span className="font-mono text-[11px] sm:text-xs tabular-nums text-amber-200/80 whitespace-nowrap">
              {southTotal} seeds <span className="hidden lg:inline">· {southPlayable} playable</span> · {captures.south} cap
            </span>
            <span className="font-semibold whitespace-nowrap">
              {gameMode === 'ai' ? 'South · You' : 'South · P1'}
            </span>
          </div>
        </div>

        {/* Focal Anchor: The 4x8 Carved Hardwood Omweso Board */}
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

        {/* Board Utility Strip (Speed, Hint, Undo, Flow Arrows, Audio) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleHint}
              disabled={isAnimating || isAIThinking || !!gameOver || isCustomSetup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#231914] hover:bg-[#2F221B] disabled:opacity-40 border border-amber-100/10 text-xs font-medium text-[#F5EDE3] whitespace-nowrap transition-colors"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
              Hint
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={isAnimating || isAIThinking || moveLog.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#231914] hover:bg-[#2F221B] disabled:opacity-40 border border-amber-100/10 text-xs font-medium text-[#F5EDE3] whitespace-nowrap transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </button>

            <button
              type="button"
              onClick={() => setShowFlowGuides((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                showFlowGuides
                  ? 'bg-[#6E3E1E] border-amber-400/30 text-[#F5EDE3]'
                  : 'bg-[#231914] hover:bg-[#2F221B] border-amber-100/10 text-[#C7B8A5]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              Flow Arrows
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#231914] hover:bg-[#2F221B] border border-amber-100/10 text-xs font-medium text-[#C7B8A5] whitespace-nowrap transition-colors"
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
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#231914] hover:bg-[#2F221B] border border-amber-100/10 text-xs font-medium text-[#C7B8A5] whitespace-nowrap transition-colors"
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
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                akakyalaEnabled
                  ? 'bg-[#6E3E1E] border-amber-400/30 text-[#F5EDE3]'
                  : 'bg-[#231914] hover:bg-[#2F221B] border-amber-100/10 text-[#C7B8A5]'
              }`}
              title="Tournament knockout: win if you capture twice before your opponent captures once"
            >
              Akakyala {akakyalaEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-[#C7B8A5]">Sowing pace:</span>
            <div className="flex items-center p-0.5 rounded-lg bg-[#221914] border border-amber-100/10">
              {(['instant', 'fast', 'normal', 'study'] as SowingSpeed[]).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize whitespace-nowrap transition-colors ${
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

        {/* Victory Summary Card (shown on game completion) */}
        {gameOver && (
          <div className="mt-6 rounded-2xl bg-[#241A14] border border-amber-400/35 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F5EDE3]">
                  Game Over —{' '}
                  {gameOver.winner
                    ? `${playerLabel(gameOver.winner)} Wins`
                    : 'Match Drawn'}
                </h2>
                <p className="mt-1 text-sm text-[#C7B8A5] font-mono tabular-nums">
                  {winReasonLabel(gameOver.winType)}
                  {' · '}
                  Final count: South {southTotal} — North {northTotal}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => startNewMatch()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] text-[#16110E] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Start New
            </button>
          </div>
        )}
        {gameOverOverlay}

        {/* Move History & Telemetry Table */}
        <section id="move-log" className="mt-10">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="font-display text-xl font-semibold text-[#F5EDE3]">
              Match Move Log
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#C7B8A5]">
              {moveLog.length} {moveLog.length === 1 ? 'turn' : 'turns'} recorded
            </span>
          </div>

          <div className="rounded-xl bg-[#1F1712] border border-amber-100/10 overflow-hidden">
            {moveLog.length === 0 ? (
              <div className="p-6 text-sm text-[#C7B8A5]">
                No moves played yet. Select any pit in your South territory containing 2 or more seeds to begin sowing counter-clockwise.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-amber-100/10 bg-[#18120E] text-[#C7B8A5]">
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
        </section>

        {/* Reference Photo, YouTube Guide & Interactive Rules */}
        <RulesAndHeritage />
      </main>

      <footer className="mt-16 border-t border-amber-100/10 py-6 text-center text-xs text-[#C7B8A5]/70">
        Omweso · Traditional Four-Row Mancala of Uganda
      </footer>
    </div>
    </LandscapeGuard>
  );
}
