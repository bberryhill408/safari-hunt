CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  guest TEXT,
  hostSeen INTEGER NOT NULL,
  guestSeen INTEGER NOT NULL DEFAULT 0,
  hostState TEXT,
  guestState TEXT
);
--> statement-breakpoint
CREATE INDEX rooms_expiry ON rooms(hostSeen);
