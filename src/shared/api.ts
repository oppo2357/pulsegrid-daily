import type { DailyPuzzle, MirrorState } from './engine';

export type LeaderboardEntry = {
  username: string;
  moves: number;
  elapsedSec: number;
  perfectPar: boolean;
};

export type CommunityStats = {
  totalSolvers: number;
  parOrBetterCount: number;
  avgMoves: number;
  histogram: Record<string, number>;
};

export type DailyStateResponse = {
  type: 'daily';
  postId: string;
  username: string;
  todayKey: string;
  puzzle: DailyPuzzle;
  userSolved: boolean;
  userMoves: number | null;
  userElapsedSec: number | null;
  userStreak: number;
  community: CommunityStats;
  leaderboard: LeaderboardEntry[];
};

export type SubmitSolveRequest = {
  dateKey: string;
  mirrors: MirrorState[];
  moves: number;
  elapsedSec: number;
};

export type SubmitSolveResponse = {
  type: 'submit';
  verified: boolean;
  alreadySolved: boolean;
  moves: number;
  elapsedSec: number;
  optimalPar: number;
  userStreak: number;
  percentile: number;
  community: CommunityStats;
  leaderboard: LeaderboardEntry[];
};

export type ShareCommentRequest = {
  dateKey: string;
  text: string;
};

export type ShareCommentResponse = {
  type: 'share';
  ok: boolean;
  commentId?: string;
  message: string;
};
