-- 0119: Extra NEW USER amethyst frame variant from the supplied animation.
-- Never extend an existing claim or debit coins. Existing claimants receive
-- the second frame only until their ORIGINAL claim expiration.
INSERT OR IGNORE INTO sharika_cosmetics_catalog
  (id,kind,name,art_key,price_coins,active)
VALUES
  ('frame_style:new-user-amethyst','frame_style',
   'NEW USER Amethyst Frame','new-user-amethyst',1,0);

INSERT OR IGNORE INTO sharika_cosmetic_inventory
  (auth_uid,item_id,source,request_id,expires_at_ms)
SELECT c.auth_uid,'frame_style:new-user-amethyst',
       'admin_grant','new-user-welcome:frame_style:new-user-amethyst',
       c.expires_at_ms
FROM sharika_new_user_welcome_claims c
JOIN sharika_users u ON u.auth_uid=c.auth_uid AND u.status='active'
WHERE c.expires_at_ms>CAST(unixepoch('now') AS INTEGER)*1000;
