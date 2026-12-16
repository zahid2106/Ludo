import type {
  GamePhase,
  LudoGameState,
  MoveRecord,
  PawnState,
  PlayerColor,
  PlayerSeat,
} from './types.ts';

export const COLOR_ORDER: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set<number>([8, 21, 34, 47]);

export interface ColorVisualConfig {
  label: string;
  hex: string;
  accentHex: string;
  darkHex: string;
  startTrackIndex: number;
  cameraAzimuth: number; // radians in XZ plane from board center
}

export const PLAYER_VISUALS: Record<PlayerColor, ColorVisualConfig> = {
  red: {
    label: 'Crimson',
    hex: '#D9383A',
    accentHex: '#F26B6D',
    darkHex: '#8C1D1E',
    startTrackIndex: 0,
    cameraAzimuth: -Math.PI * 0.75,
  },
  green: {
    label: 'Emerald',
    hex: '#239B56',
    accentHex: '#4CD084',
    darkHex: '#145A32',
    startTrackIndex: 13,
    cameraAzimuth: -Math.PI * 0.25,
  },
  yellow: {
    label: 'Saffron',
    hex: '#E5A91A',
    accentHex: '#F9CA4B',
    darkHex: '#9A6E08',
    startTrackIndex: 26,
    cameraAzimuth: Math.PI * 0.25,
  },
  blue: {
    label: 'Cobalt',
    hex: '#2874C8',
    accentHex: '#5CA2F0',
    darkHex: '#17467B',
    startTrackIndex: 39,
    cameraAzimuth: Math.PI * 0.75,
  },
};

export interface GridCoord {
  row: number;
  col: number;
}

/**
 * 52-cell clockwise outer Ludo track on a 15x15 grid (rows 0..14, cols 0..14).
 * Index 0 is Red start (6,1); 13 is Green start (1,8);
 * 26 is Yellow start (8,13); 39 is Blue start (13,6).
 */
export const OUTER_TRACK_COORDS: GridCoord[] = [
  // 0..4: Red arm top row moving right
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // 5..10: Top arm left col moving up
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 }, // 8 = Star safe
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // 11: Top middle turn
  { row: 0, col: 7 },
  // 12..17: Top arm right col moving down
  { row: 0, col: 8 },
  { row: 1, col: 8 }, // 13 = Green start safe
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // 18..23: Right arm top row moving right
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 }, // 21 = Star safe
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // 24: Right middle turn
  { row: 7, col: 14 },
  // 25..30: Right arm bottom row moving left
  { row: 8, col: 14 },
  { row: 8, col: 13 }, // 26 = Yellow start safe
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // 31..36: Bottom arm right col moving down
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 }, // 34 = Star safe
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // 37: Bottom middle turn
  { row: 14, col: 7 },
  // 38..43: Bottom arm left col moving up
  { row: 14, col: 6 },
  { row: 13, col: 6 }, // 39 = Blue start safe
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // 44..49: Left arm bottom row moving left
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 }, // 47 = Star safe
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // 50..51: Left middle turn & top-left corner cell
  { row: 7, col: 0 },
  { row: 6, col: 0 },
];

export const HOME_STRETCH_COORDS: Record<PlayerColor, GridCoord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

export const YARD_SLOT_COORDS: Record<PlayerColor, GridCoord[]> = {
  red: [
    { row: 1.5, col: 1.5 },
    { row: 1.5, col: 3.5 },
    { row: 3.5, col: 1.5 },
    { row: 3.5, col: 3.5 },
  ],
  green: [
    { row: 1.5, col: 10.5 },
    { row: 1.5, col: 12.5 },
    { row: 3.5, col: 10.5 },
    { row: 3.5, col: 12.5 },
  ],
  yellow: [
    { row: 10.5, col: 10.5 },
    { row: 10.5, col: 12.5 },
    { row: 12.5, col: 10.5 },
    { row: 12.5, col: 12.5 },
  ],
  blue: [
    { row: 10.5, col: 1.5 },
    { row: 10.5, col: 3.5 },
    { row: 12.5, col: 1.5 },
    { row: 12.5, col: 3.5 },
  ],
};

export const FINISH_GOAL_COORDS: Record<PlayerColor, GridCoord> = {
  red: { row: 7, col: 6.18 },
  green: { row: 6.18, col: 7 },
  yellow: { row: 7, col: 7.82 },
  blue: { row: 7.82, col: 7 },
};

export function getGlobalTrackIndex(color: PlayerColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  const start = PLAYER_VISUALS[color].startTrackIndex;
  return (start + progress) % 52;
}

export function getPawnGridCoord(color: PlayerColor, pawnId: number, progress: number): GridCoord {
  if (progress < 0) {
    return YARD_SLOT_COORDS[color][pawnId];
  }
  if (progress <= 50) {
    const idx = getGlobalTrackIndex(color, progress)!;
    return OUTER_TRACK_COORDS[idx];
  }
  if (progress <= 55) {
    return HOME_STRETCH_COORDS[color][progress - 51];
  }
  return FINISH_GOAL_COORDS[color];
}

export function gridToWorldXZ(coord: GridCoord, cellSize = 1): { x: number; z: number } {
  return {
    x: (coord.col - 7) * cellSize,
    z: (coord.row - 7) * cellSize,
  };
}

export function getActiveColorsForCount(count: 2 | 3 | 4): PlayerColor[] {
  if (count === 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

function createPawns(color: PlayerColor): PawnState[] {
  return [0, 1, 2, 3].map((id) => ({ id, color, progress: -1 }));
}

export function createInitialGameState(
  roomCode: string,
  activeColors: PlayerColor[] = ['red', 'green', 'yellow', 'blue'],
  phase: GamePhase = 'waiting_roll'
): LudoGameState {
  const seats = {} as Record<PlayerColor, PlayerSeat>;
  for (const color of COLOR_ORDER) {
    const isActive = activeColors.includes(color);
    seats[color] = {
      color,
      name: `${PLAYER_VISUALS[color].label}`,
      control: isActive ? 'human' : 'empty',
      playerToken: null,
      connected: false,
      isHost: false,
      finishRank: null,
      pawns: createPawns(color),
    };
  }

  return {
    roomCode,
    phase,
    activeColors,
    seats,
    turnIndex: 0,
    currentDice: null,
    consecutiveSixes: 0,
    legalPawnIds: [],
    winnerOrder: [],
    lastMove: null,
    statusBanner: `${PLAYER_VISUALS[activeColors[0]].label} to roll`,
    rollNonce: 0,
  };
}

export function getCurrentTurnColor(state: LudoGameState): PlayerColor {
  return state.activeColors[state.turnIndex] ?? 'red';
}

export function computeLegalPawnIds(
  state: LudoGameState,
  color: PlayerColor,
  diceValue: number
): number[] {
  const seat = state.seats[color];
  if (!seat) return [];
  const legal: number[] = [];
  for (const pawn of seat.pawns) {
    if (pawn.progress === 56) continue;
    if (pawn.progress === -1) {
      if (diceValue === 6) legal.push(pawn.id);
    } else if (pawn.progress + diceValue <= 56) {
      legal.push(pawn.id);
    }
  }
  return legal;
}

export function advanceTurnIndex(state: LudoGameState): number {
  const count = state.activeColors.length;
  for (let offset = 1; offset <= count; offset++) {
    const candidateIdx = (state.turnIndex + offset) % count;
    const candidateColor = state.activeColors[candidateIdx];
    const seat = state.seats[candidateColor];
    if (seat && seat.finishRank === null && seat.control !== 'empty') {
      return candidateIdx;
    }
  }
  return state.turnIndex;
}

let nextMoveId = 1;

export function applyDiceRoll(
  state: LudoGameState,
  forcedRoll?: number
): { nextState: LudoGameState; rolledValue: number } {
  const turnColor = getCurrentTurnColor(state);
  const diceValue =
    forcedRoll !== undefined ? forcedRoll : Math.floor(Math.random() * 6) + 1;

  const nextSixes = diceValue === 6 ? state.consecutiveSixes + 1 : 0;

  // Standard 3 consecutive sixes forfeit rule
  if (nextSixes >= 3) {
    const nextTurnIdx = advanceTurnIndex(state);
    const nextColor = state.activeColors[nextTurnIdx];
    const forfeitRecord: MoveRecord = {
      id: nextMoveId++,
      color: turnColor,
      pawnId: -1,
      fromProgress: -1,
      toProgress: -1,
      diceValue,
      captured: [],
      bonusRoll: false,
      forfeitedThreeSixes: true,
      timestamp: Date.now(),
    };
    return {
      rolledValue: diceValue,
      nextState: {
        ...state,
        phase: 'waiting_roll',
        currentDice: diceValue,
        consecutiveSixes: 0,
        legalPawnIds: [],
        turnIndex: nextTurnIdx,
        lastMove: forfeitRecord,
        statusBanner: `Three 6s in a row! ${PLAYER_VISUALS[turnColor].label} forfeits turn · ${PLAYER_VISUALS[nextColor].label} to roll`,
        rollNonce: state.rollNonce + 1,
      },
    };
  }

  const legalPawnIds = computeLegalPawnIds(state, turnColor, diceValue);

  if (legalPawnIds.length === 0) {
    const nextTurnIdx = advanceTurnIndex(state);
    const nextColor = state.activeColors[nextTurnIdx];
    return {
      rolledValue: diceValue,
      nextState: {
        ...state,
        phase: 'waiting_roll',
        currentDice: diceValue,
        consecutiveSixes: 0,
        legalPawnIds: [],
        turnIndex: nextTurnIdx,
        statusBanner: `${PLAYER_VISUALS[turnColor].label} rolled ${diceValue} · No legal moves · ${PLAYER_VISUALS[nextColor].label} to roll`,
        rollNonce: state.rollNonce + 1,
      },
    };
  }

  return {
    rolledValue: diceValue,
    nextState: {
      ...state,
      phase: 'selecting_move',
      currentDice: diceValue,
      consecutiveSixes: nextSixes,
      legalPawnIds,
      statusBanner: `${PLAYER_VISUALS[turnColor].label} rolled ${diceValue} · Choose a pawn`,
      rollNonce: state.rollNonce + 1,
    },
  };
}

export function applyPawnMove(
  state: LudoGameState,
  color: PlayerColor,
  pawnId: number
): { nextState: LudoGameState; move: MoveRecord } | null {
  if (state.phase !== 'selecting_move' || state.currentDice === null) return null;
  if (getCurrentTurnColor(state) !== color) return null;
  if (!state.legalPawnIds.includes(pawnId)) return null;

  const diceValue = state.currentDice;
  const seat = state.seats[color];
  const pawn = seat.pawns.find((p) => p.id === pawnId);
  if (!pawn) return null;

  const fromProgress = pawn.progress;
  const toProgress = fromProgress === -1 ? 0 : fromProgress + diceValue;

  // Deep clone seats
  const nextSeats = {} as Record<PlayerColor, PlayerSeat>;
  for (const c of COLOR_ORDER) {
    nextSeats[c] = {
      ...state.seats[c],
      pawns: state.seats[c].pawns.map((p) => ({ ...p })),
    };
  }

  nextSeats[color].pawns[pawnId].progress = toProgress;

  // Check capture on non-safe outer track squares (0..50)
  const captured: { color: PlayerColor; pawnId: number }[] = [];
  const destGlobal = getGlobalTrackIndex(color, toProgress);
  if (destGlobal !== null && !SAFE_TRACK_INDICES.has(destGlobal)) {
    for (const otherColor of state.activeColors) {
      if (otherColor === color) continue;
      for (const otherPawn of nextSeats[otherColor].pawns) {
        const otherGlobal = getGlobalTrackIndex(otherColor, otherPawn.progress);
        if (otherGlobal === destGlobal) {
          otherPawn.progress = -1;
          captured.push({ color: otherColor, pawnId: otherPawn.id });
        }
      }
    }
  }

  // Check if player just finished all 4 pawns
  const nextWinners = [...state.winnerOrder];
  const allHome = nextSeats[color].pawns.every((p) => p.progress === 56);
  if (allHome && nextSeats[color].finishRank === null) {
    nextSeats[color].finishRank = nextWinners.length + 1;
    nextWinners.push(color);
  }

  const reachedHome = toProgress === 56;
  const bonusRoll = !allHome && (diceValue === 6 || captured.length > 0 || reachedHome);

  // Check if game is over (only 1 non-finished active player left)
  const unfinished = state.activeColors.filter(
    (c) => nextSeats[c].finishRank === null && nextSeats[c].control !== 'empty'
  );
  let nextPhase: GamePhase = 'waiting_roll';
  let nextTurnIndex = state.turnIndex;
  let nextConsecutiveSixes = diceValue === 6 ? state.consecutiveSixes : 0;

  if (unfinished.length <= 1) {
    if (unfinished.length === 1) {
      const lastColor = unfinished[0];
      nextSeats[lastColor].finishRank = nextWinners.length + 1;
      nextWinners.push(lastColor);
    }
    nextPhase = 'finished';
  } else if (!bonusRoll) {
    const tempState: LudoGameState = { ...state, seats: nextSeats };
    nextTurnIndex = advanceTurnIndex(tempState);
    nextConsecutiveSixes = 0;
  }

  const move: MoveRecord = {
    id: nextMoveId++,
    color,
    pawnId,
    fromProgress,
    toProgress,
    diceValue,
    captured,
    bonusRoll,
    timestamp: Date.now(),
  };

  const nextColor = state.activeColors[nextTurnIndex];
  let statusBanner = `${PLAYER_VISUALS[nextColor].label} to roll`;
  if (nextPhase === 'finished') {
    statusBanner = `${PLAYER_VISUALS[nextWinners[0]].label} wins the match!`;
  } else if (captured.length > 0) {
    statusBanner = `${PLAYER_VISUALS[color].label} captured! Bonus roll`;
  } else if (reachedHome) {
    statusBanner = `${PLAYER_VISUALS[color].label} reached Home! Bonus roll`;
  } else if (bonusRoll) {
    statusBanner = `${PLAYER_VISUALS[color].label} rolled 6 · Bonus roll`;
  }

  return {
    move,
    nextState: {
      ...state,
      phase: nextPhase,
      seats: nextSeats,
      turnIndex: nextTurnIndex,
      currentDice: null,
      consecutiveSixes: nextConsecutiveSixes,
      legalPawnIds: [],
      winnerOrder: nextWinners,
      lastMove: move,
      statusBanner,
    },
  };
}

/**
 * Simple smart bot heuristic:
 * 1. Capture opponent pawn if possible
 * 2. Reach exact Home (56)
 * 3. Deploy pawn from yard on 6
 * 4. Advance furthest pawn onto a safe square
 * 5. Advance furthest pawn
 */
export function chooseBestBotPawn(state: LudoGameState, color: PlayerColor): number {
  const legal = state.legalPawnIds;
  if (legal.length <= 1) return legal[0] ?? 0;
  const dice = state.currentDice ?? 1;

  let bestId = legal[0];
  let bestScore = -Infinity;

  for (const pawnId of legal) {
    const pawn = state.seats[color].pawns[pawnId];
    const targetProgress = pawn.progress === -1 ? 0 : pawn.progress + dice;
    let score = targetProgress;

    if (targetProgress === 56) score += 200;
    if (pawn.progress === -1) score += 90;

    const targetGlobal = getGlobalTrackIndex(color, targetProgress);
    if (targetGlobal !== null) {
      if (SAFE_TRACK_INDICES.has(targetGlobal)) score += 45;
      if (!SAFE_TRACK_INDICES.has(targetGlobal)) {
        for (const other of state.activeColors) {
          if (other === color) continue;
          const hit = state.seats[other].pawns.some(
            (op) => getGlobalTrackIndex(other, op.progress) === targetGlobal
          );
          if (hit) score += 160;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = pawnId;
    }
  }

  return bestId;
}
