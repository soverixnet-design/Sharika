ALTER TABLE sharika_monkey_greedy_round_windows ADD COLUMN bets_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sharika_monkey_greedy_round_windows ADD COLUMN stake INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sharika_monkey_greedy_round_windows ADD COLUMN bet_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sharika_monkey_greedy_round_windows ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
