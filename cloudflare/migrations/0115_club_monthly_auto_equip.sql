-- Monthly Club cosmetic items are automatically equipped only when
-- the user has not explicitly selected another item of that kind.
-- Requires 0114 and current Cosmetics equipped/inventory tables.
-- Virtual-only. No balance, receipt, ranking or unrelated equipment updates.
CREATE TRIGGER IF NOT EXISTS sharika_club_monthly_auto_equip
AFTER INSERT ON sharika_cosmetic_inventory
WHEN NEW.source='admin_grant' AND
  (NEW.item_id LIKE 'frame_style:club-%' OR NEW.item_id LIKE 'medal_style:club-%')
BEGIN
  INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id)
  SELECT NEW.auth_uid,
    CASE WHEN NEW.item_id LIKE 'frame_style:club-%'
      THEN 'frame_style' ELSE 'medal_style' END,
    NEW.item_id
  WHERE EXISTS(
    SELECT 1 FROM sharika_club_members m
    JOIN sharika_clubs c ON c.id=m.club
    WHERE m.uid=NEW.auth_uid AND c.status='active'
  )
  ON CONFLICT(auth_uid,kind) DO UPDATE SET
    item_id=excluded.item_id,equipped_at=datetime('now')
  WHERE sharika_cosmetic_equipped.item_id LIKE 'frame_style:club-%'
     OR sharika_cosmetic_equipped.item_id LIKE 'medal_style:club-%';
END;

-- Existing approved, active members got inventory in 0114; equip those
-- cosmetics only if no item is equipped or an older Club-tier is equipped.
-- An explicit user choice of a different frame or medal always wins.
INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id)
SELECT m.uid,cat.kind,cat.id
FROM sharika_club_members m
JOIN sharika_clubs c ON c.id=m.club
JOIN sharika_club_monthly_rewards r
 ON r.uid=m.uid AND r.club=c.id
 AND r.month_key=strftime('%Y-%m','now')
JOIN sharika_cosmetics_catalog cat
 ON cat.id IN (
  'frame_style:club-'||
    CASE WHEN c.exp>=1000000000 THEN 'diamond'
         WHEN c.exp>=100000000 THEN 'gold'
         WHEN c.exp>=20000000 THEN 'silver' ELSE 'bronze' END,
  'medal_style:club-'||
    CASE WHEN c.exp>=1000000000 THEN 'diamond'
         WHEN c.exp>=100000000 THEN 'gold'
         WHEN c.exp>=20000000 THEN 'silver' ELSE 'bronze' END
 )
JOIN sharika_cosmetic_inventory i
 ON i.auth_uid=m.uid AND i.item_id=cat.id
WHERE c.status='active'
 AND i.expires_at_ms>CAST(unixepoch('now') AS INTEGER)*1000
ON CONFLICT(auth_uid,kind) DO UPDATE SET
 item_id=excluded.item_id,equipped_at=datetime('now')
WHERE sharika_cosmetic_equipped.item_id LIKE 'frame_style:club-%'
   OR sharika_cosmetic_equipped.item_id LIKE 'medal_style:club-%';
