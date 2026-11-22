-- Club-only monthly virtual cosmetic rewards. Apply only after verifying the
-- Club tables and existing migration history in the target D1 database.
-- This changes no coin balances, Gift rankings, or weekly prize entitlements.
INSERT OR IGNORE INTO sharika_cosmetics_catalog(id,kind,name,art_key,price_coins,active)
VALUES
 ('medal_style:club-bronze','medal_style','Bronze Club Monthly Medal','club-bronze',1,0),
 ('frame_style:club-bronze','frame_style','Bronze Club Monthly Frame','club-bronze',1,0),
 ('medal_style:club-silver','medal_style','Silver Club Monthly Medal','club-silver',1,0),
 ('frame_style:club-silver','frame_style','Silver Club Monthly Frame','club-silver',1,0),
 ('medal_style:club-gold','medal_style','Gold Club Monthly Medal','club-gold',1,0),
 ('frame_style:club-gold','frame_style','Gold Club Monthly Frame','club-gold',1,0),
 ('medal_style:club-diamond','medal_style','Diamond Club Monthly Medal','club-diamond',1,0),
 ('frame_style:club-diamond','frame_style','Diamond Club Monthly Frame','club-diamond',1,0);

CREATE TABLE IF NOT EXISTS sharika_club_monthly_rewards(
 uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 club INTEGER NOT NULL REFERENCES sharika_clubs(id),
 month_key TEXT NOT NULL CHECK(length(month_key)=7),
 level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 4),
 expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms>0),
 granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(uid,month_key)
);
CREATE INDEX IF NOT EXISTS idx_club_monthly_reward_club ON sharika_club_monthly_rewards(club,month_key);

-- A verified owner/approved member/invite-accept receives the two cosmetics.
-- Nothing is awarded to a pending application.
CREATE TRIGGER IF NOT EXISTS sharika_club_monthly_on_join
AFTER INSERT ON sharika_club_members
BEGIN
 INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms)
 SELECT NEW.uid,cat.id,'admin_grant',
        'club-monthly:'||NEW.club||':'||strftime('%Y-%m','now')||':'||cat.id,
        unixepoch('now','start of month','+1 month')*1000
 FROM sharika_clubs c JOIN sharika_cosmetics_catalog cat
   ON cat.id IN (
    'medal_style:club-'||(CASE WHEN c.exp>=1000000000 THEN 'diamond' WHEN c.exp>=100000000 THEN 'gold' WHEN c.exp>=20000000 THEN 'silver' ELSE 'bronze' END),
    'frame_style:club-'||(CASE WHEN c.exp>=1000000000 THEN 'diamond' WHEN c.exp>=100000000 THEN 'gold' WHEN c.exp>=20000000 THEN 'silver' ELSE 'bronze' END)
   )
 WHERE c.id=NEW.club AND c.status='active'
 ON CONFLICT(auth_uid,item_id) DO UPDATE SET
 expires_at_ms=excluded.expires_at_ms,request_id=excluded.request_id;
 INSERT INTO sharika_club_monthly_rewards(uid,club,month_key,level,expires_at_ms)
 SELECT NEW.uid,c.id,strftime('%Y-%m','now'),
   CASE WHEN c.exp>=1000000000 THEN 4 WHEN c.exp>=100000000 THEN 3 WHEN c.exp>=20000000 THEN 2 ELSE 1 END,
   unixepoch('now','start of month','+1 month')*1000
 FROM sharika_clubs c WHERE c.id=NEW.club AND c.status='active'
 ON CONFLICT(uid,month_key) DO UPDATE SET
 club=excluded.club,level=excluded.level,expires_at_ms=excluded.expires_at_ms;
END;

-- Leaving, removal, and Club dissolution immediately revoke Club cosmetics.
-- Other cosmetics and settled coin awards remain untouched.
CREATE TRIGGER IF NOT EXISTS sharika_club_monthly_on_leave
AFTER DELETE ON sharika_club_members
BEGIN
 DELETE FROM sharika_cosmetic_equipped WHERE auth_uid=OLD.uid
 AND item_id IN (
  'medal_style:club-bronze','frame_style:club-bronze',
  'medal_style:club-silver','frame_style:club-silver',
  'medal_style:club-gold','frame_style:club-gold',
  'medal_style:club-diamond','frame_style:club-diamond');
 DELETE FROM sharika_cosmetic_inventory WHERE auth_uid=OLD.uid
 AND source='admin_grant' AND item_id IN (
  'medal_style:club-bronze','frame_style:club-bronze',
  'medal_style:club-silver','frame_style:club-silver',
  'medal_style:club-gold','frame_style:club-gold',
  'medal_style:club-diamond','frame_style:club-diamond');
END;

-- Additive backfill for pre-existing active Club members, never pending users.
INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms)
SELECT m.uid,cat.id,'admin_grant',
 'club-monthly:'||c.id||':'||strftime('%Y-%m','now')||':'||cat.id,
 unixepoch('now','start of month','+1 month')*1000
FROM sharika_club_members m JOIN sharika_clubs c ON c.id=m.club
JOIN sharika_cosmetics_catalog cat
 ON cat.id IN (
  'medal_style:club-'||(CASE WHEN c.exp>=1000000000 THEN 'diamond' WHEN c.exp>=100000000 THEN 'gold' WHEN c.exp>=20000000 THEN 'silver' ELSE 'bronze' END),
  'frame_style:club-'||(CASE WHEN c.exp>=1000000000 THEN 'diamond' WHEN c.exp>=100000000 THEN 'gold' WHEN c.exp>=20000000 THEN 'silver' ELSE 'bronze' END)
 )
WHERE c.status='active'
ON CONFLICT(auth_uid,item_id) DO UPDATE SET expires_at_ms=excluded.expires_at_ms,
 request_id=excluded.request_id;

INSERT INTO sharika_club_monthly_rewards(uid,club,month_key,level,expires_at_ms)
SELECT m.uid,c.id,strftime('%Y-%m','now'),
 CASE WHEN c.exp>=1000000000 THEN 4 WHEN c.exp>=100000000 THEN 3 WHEN c.exp>=20000000 THEN 2 ELSE 1 END,
 unixepoch('now','start of month','+1 month')*1000
FROM sharika_club_members m JOIN sharika_clubs c ON c.id=m.club
WHERE c.status='active'
ON CONFLICT(uid,month_key) DO UPDATE SET club=excluded.club,level=excluded.level,
 expires_at_ms=excluded.expires_at_ms;
