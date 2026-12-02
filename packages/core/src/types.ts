export type FlagStatus = 'active' | 'archived' | 'removed';

export interface Flag {
  name: string;
  owner: string;
  status: FlagStatus;
  createdAt: string; // ISO date (YYYY-MM-DD)
  expiresAt?: string; // ISO date (YYYY-MM-DD)
  reason?: string;
}

export interface ParseError {
  index: number;
  field?: string;
  message: string;
}

export interface ParseResult {
  flags: Flag[];
  errors: ParseError[];
}

export type FlagFormat = 'yaml' | 'json' | 'csv' | 'env';
