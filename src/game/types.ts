export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';

export type SeatControlType = 'human' | 'bot' | 'empty';

export type GamePhase =
  | 'lobby'
  | 'waiting_roll'
  | 'rolling'
  | 'selecting_move'
  | 'animating_move'
  | 'finished';

export interface PawnState {
  id: number; // 0..3 within player
  color: PlayerColor;
  progress: number; // -1 = yard, 0..50 = outer track, 51..55 = home stretch, 56 = finished
}

export interface PlayerSeat {
  color: PlayerColor;
  name: string;
  control: SeatControlType;
  playerToken: string | null;
  connected: boolean;
  isHost: boolean;
  finishRank: number | null; // 1, 2, 3, 4 when all 4 pawns reach 56
  pawns: PawnState[];
}

export interface MoveRecord {
  id: number;
  color: PlayerColor;
  pawnId: number;
  fromProgress: number;
  toProgress: number;
  diceValue: number;
  captured: { color: PlayerColor; pawnId: number }[];
  bonusRoll: boolean;
  allFourHome?: boolean;
  forfeitedThreeSixes?: boolean;
  timestamp: number;
}

export interface LudoGameState {
  roomCode: string;
  phase: GamePhase;
  activeColors: PlayerColor[];
  seats: Record<PlayerColor, PlayerSeat>;
  turnIndex: number; // index into activeColors
  currentDice: number | null;
  consecutiveSixes: number;
  legalPawnIds: number[];
  winnerOrder: PlayerColor[];
  lastMove: MoveRecord | null;
  statusBanner: string;
  rollNonce: number; // increments every roll so 3D dice always triggers fresh spin
  teamMode?: boolean; // 2v2 Partner Mode: Red+Yellow vs Green+Blue (4 physical friends only)
}

export interface RoomSummary {
  roomCode: string;
  playerCount: number;
  maxPlayers: number;
  started: boolean;
}
