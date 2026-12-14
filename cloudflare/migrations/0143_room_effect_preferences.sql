CREATE TABLE IF NOT EXISTS sharika_room_effect_preferences (
 auth_uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid) ON DELETE CASCADE,
 gift INTEGER NOT NULL DEFAULT 1 CHECK(gift IN (0,1)),
 entry INTEGER NOT NULL DEFAULT 1 CHECK(entry IN (0,1))
);
