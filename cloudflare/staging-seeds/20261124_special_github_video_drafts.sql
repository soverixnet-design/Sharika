-- Staging ONLY: admin-editable placeholders for approved GITHUB gift media.
-- No MP4/WebM/GIF/SVGA source is copied, linked, charged, or enabled here.
-- Never apply this file against production, and never automatically migrate it.
-- An operator must verify actual rights, transparency, visual fidelity, and
-- distinct price/receipt paths BEFORE publishing each draft independently.
-- All existing gifts and their prices are preserved by INSERT OR IGNORE.
INSERT OR IGNORE INTO sharika_gifts
  (id,name,emoji,tab,price_coins,image_url,animation_url,active,audio_url,gift_group)
VALUES
  (200001,'Rose Storm','🌹',1,100000,NULL,NULL,0,'','special'),
  (200002,'Love Heart Rain','💗',1,100000,NULL,NULL,0,'','special'),
  (200003,'Magic Ring','💍',1,500000,NULL,NULL,0,'','special'),
  (200004,'Diamond Blast','💎',1,500000,NULL,NULL,0,'','special'),
  (200005,'Royal Crown Special','👑',1,1000000,NULL,NULL,0,'','special'),
  (200006,'Golden Car','🏎️',1,1000000,NULL,NULL,0,'','special'),
  (200007,'Fantasy Castle','🏰',1,2000000,NULL,NULL,0,'','special'),
  (200008,'Angel Entry','🪽',1,2000000,NULL,NULL,0,'','special'),
  (200009,'Rocket Launch','🚀',1,5000000,NULL,NULL,0,'','special'),
  (200010,'King Throne','🦁',1,5000000,NULL,NULL,0,'','special'),
  (200011,'Carnival Show','🎆',1,10000000,NULL,NULL,0,'','special'),
  (200012,'Galaxy Universe','🌌',1,10000000,NULL,NULL,0,'','special');
