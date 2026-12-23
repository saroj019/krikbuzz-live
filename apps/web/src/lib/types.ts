export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt?: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal: string | null;
  strikeRate: number;
}

export interface BowlerStat {
  name: string;
  runs: number;
  legalBalls: number;
  wickets: number;
  overs: string;
  economy: number;
}

export interface BallEvent {
  id?: string | number;
  match_id?: string;
  seq: number;
  innings: number;
  over: number;
  ball: number;
  legal: boolean;
  runs: number;
  runs_off_bat?: number;
  extras: number;
  extra_type: string | null;
  wicket: boolean;
  wicket_type: string | null;
  batter: string;
  non_striker?: string;
  bowler: string;
  batting_team: string;
  bowling_team: string;
  event_label: string;
  commentary: string | null;
  created_at?: string;
}

export interface ScoreSummary {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  fours: number;
  sixes: number;
  target: number | null;
  requiredRuns: number | null;
  lastSeq?: number;
  currentOver: number;
  currentOverBalls?: BallEvent[];
  recentBalls?: BallEvent[];
  batters?: BatterStat[];
  bowlers?: BowlerStat[];
}

export interface MatchInfo {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  teamAId?: string | null;
  teamBId?: string | null;
  teamAShort: string;
  teamBShort: string;
  teamAPlayers?: string[];
  teamBPlayers?: string[];
  venue: string;
  format: string;
  oversPerInnings: number;
  mode?: 'simulator' | 'manual';
  status: 'upcoming' | 'live' | 'innings_break' | 'completed';
  lastSeq: number;
  innings: number;
  currentOver: number;
  overStarted: boolean;
  score: ScoreSummary;
}

export type PlayerRole = 'batter' | 'bowler' | 'all-rounder' | 'wicket-keeper';

export interface Player {
  id: string;
  name: string;
  user_id: string | null;
  team_id: string | null;
  team_name: string | null;
  role: PlayerRole;
  batting_style: 'right-hand' | 'left-hand';
  bowling_style: string;
  jersey_number: number | null;
  bio: string;
  status: 'active' | 'free_agent';
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  short_name: string;
  city: string;
  logo_color: string;
  player_count: number;
  players: Player[];
  created_at: string;
}

export interface Prediction {
  id: string | number;
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  points: number | null;
  scored: boolean;
  actual_runs: number | null;
  created_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  name: string;
  points: number;
  predictions_count: number;
  exact_hits: number;
}

export interface ChatMessage {
  id: string | number;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  created_at: string;
}

export interface InningsSummary {
  id: string | number;
  match_id: string;
  innings: number;
  text: string;
  highlights: string[];
}
