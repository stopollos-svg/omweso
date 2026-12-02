export type Player = 'south' | 'north';
export type Direction = 1 | -1; // 1 = Counter-Clockwise (Forward), -1 = Clockwise (Reverse)
export type OpeningPreset = 'balanced' | 'outer_fours' | 'ntale' | 'custom';
export type GameMode = 'ai' | 'local';
export type AIDifficulty = 'apprentice' | 'master' | 'grandmaster';
export type WinType = 'NO_MOVES' | 'EMITWE_EBIRI' | 'AKAKYALA' | 'CYCLE_DRAW';

export interface BoardState {
  south: number[]; // 16 pits indexed 0..15 in CCW order
  north: number[]; // 16 pits indexed 0..15 in CCW order
}

export interface MoveOption {
  player: Player;
  pitIndex: number; // 0..15
  direction: Direction;
  col: number; // 0..7
  isInner: boolean;
  preview: MoveResult;
}

export type StepType =
  | 'PICKUP'
  | 'DROP'
  | 'CAPTURE'
  | 'RELAY_PICKUP'
  | 'END_TURN';

export interface MoveStep {
  type: StepType;
  actor: Player;
  pitOwner: Player;
  pitIndex: number;
  handCount: number;
  capturedCount?: number;
  capturedCol?: number;
  lapStartPit?: number;
  board: BoardState;
  message: string;
}

export interface MoveResult {
  valid: boolean;
  finalBoard: BoardState;
  capturedTotal: number;
  capturedCols: number[];
  laps: number;
  winType: WinType | null;
  winner: Player | null;
  steps: MoveStep[];
  notation: string;
}

/**
 * In authentic Ugandan Omweso, reverse (clockwise) captures may only originate
 * from a player's four leftmost pits: outer columns 1 & 2 (indices 0, 1) and
 * inner columns 1 & 2 (indices 14, 15 in each player's CCW territory array).
 */
export const LEFTMOST_PITS = new Set([0, 1, 14, 15]);
export const COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export function cloneBoard(board: BoardState): BoardState {
  return {
    south: [...board.south],
    north: [...board.north],
  };
}

export function getOpponent(player: Player): Player {
  return player === 'south' ? 'north' : 'south';
}

/**
 * Maps visual grid (row 0..3, col 0..7) to { owner, pitIndex }
 * Row 0: North Outer (pit 7 down to 0, left to right)
 * Row 1: North Inner (pit 8 up to 15, left to right)
 * Row 2: South Inner (pit 15 down to 8, left to right)
 * Row 3: South Outer (pit 0 up to 7, left to right)
 */
export function gridToPit(row: number, col: number): { owner: Player; pitIndex: number } {
  if (row === 0) return { owner: 'north', pitIndex: 7 - col };
  if (row === 1) return { owner: 'north', pitIndex: 8 + col };
  if (row === 2) return { owner: 'south', pitIndex: 15 - col };
  return { owner: 'south', pitIndex: col };
}

export function pitToCol(owner: Player, pitIndex: number): number {
  if (owner === 'south') {
    return pitIndex < 8 ? pitIndex : 15 - pitIndex;
  }
  return pitIndex < 8 ? 7 - pitIndex : pitIndex - 8;
}

export function isInnerPit(pitIndex: number): boolean {
  return pitIndex >= 8 && pitIndex <= 15;
}

export function formatPitCoord(owner: Player, pitIndex: number): string {
  const col = pitToCol(owner, pitIndex);
  const rowLabel = owner === 'north'
    ? (isInnerPit(pitIndex) ? '2' : '1')
    : (isInnerPit(pitIndex) ? '3' : '4');
  return `${COL_LETTERS[col]}${rowLabel}`;
}

export function createInitialBoard(preset: OpeningPreset): BoardState {
  if (preset === 'outer_fours') {
    return {
      south: [4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0],
      north: [4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0],
    };
  }
  if (preset === 'ntale') {
    // Traditional asymmetric Ugandan opening (32 seeds per side)
    return {
      south: [4, 4, 4, 4, 0, 0, 0, 0, 4, 4, 4, 4, 0, 0, 0, 0],
      north: [4, 4, 4, 4, 0, 0, 0, 0, 4, 4, 4, 4, 0, 0, 0, 0],
    };
  }
  if (preset === 'custom') {
    return {
      south: new Array(16).fill(0),
      north: new Array(16).fill(0),
    };
  }
  // 'balanced': 2 seeds in every pit (32 per side)
  return {
    south: new Array(16).fill(2),
    north: new Array(16).fill(2),
  };
}

export function createRandomAIKyeso(): number[] {
  const openings: number[][] = [
    [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
    [4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0],
    [4, 4, 4, 4, 0, 0, 0, 0, 4, 4, 4, 4, 0, 0, 0, 0],
    [0, 0, 4, 4, 4, 4, 0, 0, 0, 0, 4, 4, 4, 4, 0, 0],
    [3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1],
  ];
  return [...openings[Math.floor(Math.random() * openings.length)]];
}

export function countSeeds(pits: number[]): number {
  return pits.reduce((acc, n) => acc + n, 0);
}

export function hasLegalMoves(board: BoardState, player: Player): boolean {
  return board[player].some((count) => count >= 2);
}

function nextPit(pitIndex: number, dir: Direction): number {
  return (pitIndex + dir + 16) % 16;
}

/**
 * Simulates an Omweso move according to authentic Ugandan Omweso rules:
 * - Pick up all seeds from starting pit (>= 2 seeds).
 * - Standard sowing is counter-clockwise (dir = +1).
 * - Reverse sowing (dir = -1, clockwise) is ONLY permitted from the player's
 *   four leftmost pits (indices 0, 1, 14, 15) and ONLY if that initial lap
 *   results in a direct capture. Once reverse-captured seeds are picked up,
 *   they resume standard counter-clockwise sowing from the pit after lapStartPit.
 * - Multi-lap relay: if last seed lands in an occupied pit (now >= 2):
 *   - If inner row pit (8..15) and BOTH opposing opponent pits in that column
 *     have >= 1 seed -> CAPTURE both opponent pits!
 *     The captured seeds are sown starting immediately after `lapStartPit`.
 *   - Otherwise, scoop all seeds from landing pit, update `lapStartPit`, and continue.
 * - Turn ends when last seed lands in an empty pit (now 1 seed).
 * - Total seeds (64) are strictly conserved on every valid return path.
 */
export function simulateMove(
  initialBoard: BoardState,
  player: Player,
  startPit: number,
  direction: Direction = 1,
  collectSteps = true
): MoveResult {
  const board = cloneBoard(initialBoard);
  const opp = getOpponent(player);
  const startCount = board[player][startPit];

  if (startCount < 2) {
    return {
      valid: false,
      finalBoard: board,
      capturedTotal: 0,
      capturedCols: [],
      laps: 0,
      winType: null,
      winner: null,
      steps: [],
      notation: '',
    };
  }

  if (direction === -1 && !LEFTMOST_PITS.has(startPit)) {
    return {
      valid: false,
      finalBoard: board,
      capturedTotal: 0,
      capturedCols: [],
      laps: 0,
      winType: null,
      winner: null,
      steps: [],
      notation: '',
    };
  }

  const steps: MoveStep[] = [];
  let lapStartPit = startPit;
  let hand = board[player][startPit];
  board[player][startPit] = 0;

  let currentDir: Direction = direction;
  let laps = 1;
  let capturedTotal = 0;
  const capturedColsSet = new Set<number>();
  let currentPit = startPit;

  if (collectSteps) {
    steps.push({
      type: 'PICKUP',
      actor: player,
      pitOwner: player,
      pitIndex: startPit,
      handCount: hand,
      lapStartPit,
      board: cloneBoard(board),
      message: `Picked up ${hand} seeds from ${formatPitCoord(player, startPit)}${
        direction === -1 ? ' (Reverse)' : ''
      }`,
    });
  }

  const visitedStates = new Set<string>();
  const MAX_LAPS = 220;

  while (hand > 0) {
    currentPit = nextPit(currentPit, currentDir);
    board[player][currentPit] += 1;
    hand -= 1;

    if (collectSteps) {
      steps.push({
        type: 'DROP',
        actor: player,
        pitOwner: player,
        pitIndex: currentPit,
        handCount: hand,
        lapStartPit,
        board: cloneBoard(board),
        message: `Sowed seed into ${formatPitCoord(player, currentPit)}`,
      });
    }

    if (hand === 0) {
      // Last seed landed in an empty pit -> turn ends
      if (board[player][currentPit] === 1) {
        // Reverse move is ONLY valid if it achieved a direct capture on lap 1
        if (direction === -1 && capturedTotal === 0) {
          return {
            valid: false,
            finalBoard: cloneBoard(initialBoard),
            capturedTotal: 0,
            capturedCols: [],
            laps: 0,
            winType: null,
            winner: null,
            steps: [],
            notation: '',
          };
        }

        if (collectSteps) {
          steps.push({
            type: 'END_TURN',
            actor: player,
            pitOwner: player,
            pitIndex: currentPit,
            handCount: 0,
            board: cloneBoard(board),
            message: `Turn ended at empty pit ${formatPitCoord(player, currentPit)}`,
          });
        }
        break;
      }

      // Landed in an occupied pit (now >= 2 seeds)
      const oppInner = 23 - currentPit;
      const oppOuter = currentPit - 8;
      const canCapture =
        isInnerPit(currentPit) &&
        board[opp][oppInner] > 0 &&
        board[opp][oppOuter] > 0;

      // Reverse (clockwise) opening MUST achieve a direct capture on its first lap
      if (direction === -1 && laps === 1 && !canCapture) {
        return {
          valid: false,
          finalBoard: cloneBoard(initialBoard),
          capturedTotal: 0,
          capturedCols: [],
          laps: 0,
          winType: null,
          winner: null,
          steps: [],
          notation: '',
        };
      }

      // Cycle detection (Okunaga)
      const sig = `${board[player].join(',')}|${board[opp].join(',')}|${currentPit}|${lapStartPit}|${currentDir}`;
      if (visitedStates.has(sig) || laps >= MAX_LAPS) {
        return {
          valid: true,
          finalBoard: board,
          capturedTotal,
          capturedCols: Array.from(capturedColsSet),
          laps,
          winType: 'CYCLE_DRAW',
          winner: null,
          steps,
          notation: `${formatPitCoord(player, startPit)}${direction === -1 ? '↺' : ''}`,
        };
      }
      visitedStates.add(sig);

      if (canCapture) {
        const capCount = board[opp][oppInner] + board[opp][oppOuter];
        board[opp][oppInner] = 0;
        board[opp][oppOuter] = 0;
        capturedTotal += capCount;
        const col = pitToCol(player, currentPit);
        capturedColsSet.add(col);

        // Check Emitwe-Ebiri (capturing both end columns A & H in one turn)
        if (capturedColsSet.has(0) && capturedColsSet.has(7)) {
          // Conserve captured seeds on the winner's lapStartPit before ending
          board[player][lapStartPit] += capCount;
          if (collectSteps) {
            steps.push({
              type: 'CAPTURE',
              actor: player,
              pitOwner: player,
              pitIndex: currentPit,
              handCount: capCount,
              capturedCount: capCount,
              capturedCol: col,
              lapStartPit,
              board: cloneBoard(board),
              message: `Emitwe-Ebiri! Captured both heads (+${capCount} seeds from ${COL_LETTERS[col]})`,
            });
          }
          return {
            valid: true,
            finalBoard: board,
            capturedTotal,
            capturedCols: Array.from(capturedColsSet),
            laps,
            winType: 'EMITWE_EBIRI',
            winner: player,
            steps,
            notation: `${formatPitCoord(player, startPit)}${direction === -1 ? '↺' : ''} ×${capturedTotal}!`,
          };
        }

        // Captured seeds are re-sown starting after `lapStartPit` in standard CCW direction
        hand = capCount;
        currentPit = lapStartPit;
        currentDir = 1;
        laps += 1;

        if (collectSteps) {
          steps.push({
            type: 'CAPTURE',
            actor: player,
            pitOwner: player,
            pitIndex: currentPit,
            handCount: hand,
            capturedCount: capCount,
            capturedCol: col,
            lapStartPit,
            board: cloneBoard(board),
            message: `Captured ${capCount} seeds from column ${COL_LETTERS[col]} — re-sowing from ${formatPitCoord(player, lapStartPit)}`,
          });
        }
      } else {
        // Relay sowing: scoop all seeds from landing pit
        hand = board[player][currentPit];
        board[player][currentPit] = 0;
        lapStartPit = currentPit;
        currentDir = 1;
        laps += 1;

        if (collectSteps) {
          steps.push({
            type: 'RELAY_PICKUP',
            actor: player,
            pitOwner: player,
            pitIndex: currentPit,
            handCount: hand,
            lapStartPit,
            board: cloneBoard(board),
            message: `Relay scoop: ${hand} seeds from ${formatPitCoord(player, currentPit)}`,
          });
        }
      }
    }
  }

  // Check if opponent has any legal moves remaining
  let winType: WinType | null = null;
  let winner: Player | null = null;
  if (!hasLegalMoves(board, opp)) {
    winType = 'NO_MOVES';
    winner = player;
  }

  const dirTag = direction === -1 ? '↺' : '';
  const capTag = capturedTotal > 0 ? ` ×${capturedTotal}` : '';
  const notation = `${formatPitCoord(player, startPit)}${dirTag}${capTag}`;

  return {
    valid: true,
    finalBoard: board,
    capturedTotal,
    capturedCols: Array.from(capturedColsSet),
    laps,
    winType,
    winner,
    steps,
    notation,
  };
}

export function getLegalMoves(board: BoardState, player: Player, collectSteps = false): MoveOption[] {
  const moves: MoveOption[] = [];
  for (let pit = 0; pit < 16; pit++) {
    if (board[player][pit] < 2) continue;

    const fwd = simulateMove(board, player, pit, 1, collectSteps);
    if (fwd.valid) {
      moves.push({
        player,
        pitIndex: pit,
        direction: 1,
        col: pitToCol(player, pit),
        isInner: isInnerPit(pit),
        preview: fwd,
      });
    }

    if (LEFTMOST_PITS.has(pit)) {
      const rev = simulateMove(board, player, pit, -1, collectSteps);
      if (rev.valid && rev.capturedTotal > 0) {
        moves.push({
          player,
          pitIndex: pit,
          direction: -1,
          col: pitToCol(player, pit),
          isInner: isInnerPit(pit),
          preview: rev,
        });
      }
    }
  }
  return moves;
}

/**
 * Heuristic board evaluation from `aiPlayer`'s perspective.
 */
function evaluateBoard(board: BoardState, aiPlayer: Player): number {
  const human = getOpponent(aiPlayer);
  const aiSeeds = countSeeds(board[aiPlayer]);
  const humanSeeds = countSeeds(board[human]);

  if (!hasLegalMoves(board, human)) return 10000;
  if (!hasLegalMoves(board, aiPlayer)) return -10000;

  let score = (aiSeeds - humanSeeds) * 14;

  // Inner row control & playable pit mobility
  for (let i = 0; i < 16; i++) {
    const cAi = board[aiPlayer][i];
    const cHu = board[human][i];
    if (cAi >= 2) score += 2.5;
    if (cHu >= 2) score -= 2.5;
    if (isInnerPit(i)) {
      if (cAi > 0) score += 1.8;
      if (cHu > 0) score -= 1.8;
    }
  }

  // Threat of capture: columns where both opp pits are occupied
  for (let p = 8; p <= 15; p++) {
    const oppIn = 23 - p;
    const oppOut = p - 8;
    if (board[human][oppIn] > 0 && board[human][oppOut] > 0) {
      score += 1.5;
    }
    if (board[aiPlayer][oppIn] > 0 && board[aiPlayer][oppOut] > 0) {
      score -= 1.5;
    }
  }

  return score;
}

function minimax(
  board: BoardState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingPlayer: boolean,
  aiPlayer: Player
): number {
  const currentPlayer = maximizingPlayer ? aiPlayer : getOpponent(aiPlayer);
  const moves = getLegalMoves(board, currentPlayer, false);

  if (depth === 0 || moves.length === 0) {
    return evaluateBoard(board, aiPlayer);
  }

  moves.sort((a, b) => b.preview.capturedTotal - a.preview.capturedTotal);

  if (maximizingPlayer) {
    let maxEval = -Infinity;
    for (const m of moves) {
      if (m.preview.winner === aiPlayer) return 10000 + depth * 100;
      const ev = minimax(m.preview.finalBoard, depth - 1, alpha, beta, false, aiPlayer);
      if (ev > maxEval) maxEval = ev;
      if (ev > alpha) alpha = ev;
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const m of moves) {
      if (m.preview.winner === getOpponent(aiPlayer)) return -10000 - depth * 100;
      const ev = minimax(m.preview.finalBoard, depth - 1, alpha, beta, true, aiPlayer);
      if (ev < minEval) minEval = ev;
      if (ev < beta) beta = ev;
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

export function chooseAIMove(
  board: BoardState,
  aiPlayer: Player,
  difficulty: AIDifficulty
): MoveOption | null {
  const moves = getLegalMoves(board, aiPlayer, false);
  if (moves.length === 0) return null;

  const instantWin = moves.find((m) => m.preview.winner === aiPlayer);
  if (instantWin) return instantWin;

  if (difficulty === 'apprentice') {
    const captures = moves.filter((m) => m.preview.capturedTotal > 0);
    if (captures.length > 0 && Math.random() < 0.65) {
      captures.sort((a, b) => b.preview.capturedTotal - a.preview.capturedTotal);
      return captures[0];
    }
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const depth = difficulty === 'grandmaster' ? 3 : 2;
  let bestScore = -Infinity;
  let bestMoves: MoveOption[] = [];

  for (const m of moves) {
    const score = minimax(m.preview.finalBoard, depth - 1, -Infinity, Infinity, false, aiPlayer);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [m];
    } else if (score === bestScore) {
      bestMoves.push(m);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0];
}

export function getBestHintMove(board: BoardState, player: Player): MoveOption | null {
  return chooseAIMove(board, player, 'master');
}
