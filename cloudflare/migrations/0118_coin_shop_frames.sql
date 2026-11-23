-- 0118: permanent user-purchasable, virtual-coin frame SKUs. All artwork bundled.
-- No existing prices, wallets or role entitlements are changed.
INSERT OR IGNORE INTO sharika_cosmetics_catalog(id,kind,name,art_key,price_coins,active)
VALUES
 ('frame_style:coin-royal-gold','frame_style','Royal Gold','coin-royal-gold',20000,1),
 ('frame_style:coin-diamond-glow','frame_style','Diamond Glow','coin-diamond-glow',35000,1),
 ('frame_style:coin-emerald-wing','frame_style','Emerald Wing','coin-emerald-wing',50000,1),
 ('frame_style:coin-rose-magic','frame_style','Rose Magic','coin-rose-magic',70000,1),
 ('frame_style:coin-fire-phoenix','frame_style','Fire Phoenix','coin-fire-phoenix',90000,1),
 ('frame_style:coin-ice-queen','frame_style','Ice Queen','coin-ice-queen',120000,1),
 ('frame_style:coin-midnight-star','frame_style','Midnight Star','coin-midnight-star',150000,1),
 ('frame_style:coin-golden-butterfly','frame_style','Golden Butterfly','coin-golden-butterfly',180000,1),
 ('frame_style:coin-ocean-pearl','frame_style','Ocean Pearl','coin-ocean-pearl',220000,1),
 ('frame_style:coin-crimson-rose','frame_style','Crimson Rose','coin-crimson-rose',280000,1),
 ('frame_style:coin-royal-lotus','frame_style','Royal Lotus','coin-royal-lotus',380000,1),
 ('frame_style:coin-celestial-dragon','frame_style','Celestial Dragon','coin-celestial-dragon',500000,1);
