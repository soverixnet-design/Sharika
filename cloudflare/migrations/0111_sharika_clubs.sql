CREATE TABLE sharika_clubs(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, medal TEXT NOT NULL,
 announcement TEXT NOT NULL, owner TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 creator TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '', creation_key TEXT NOT NULL, exp INTEGER NOT NULL DEFAULT 0, UNIQUE(creator,creation_key)
);
CREATE TABLE sharika_club_members(
 uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid), club INTEGER NOT NULL REFERENCES sharika_clubs(id),
 role TEXT NOT NULL CHECK(role IN ('Owner','Admin','Member')), joined TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX sharika_club_roster ON sharika_club_members(club,role);
CREATE TABLE sharika_club_requests(
 club INTEGER NOT NULL REFERENCES sharika_clubs(id), uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 kind TEXT NOT NULL CHECK(kind IN ('apply','invite')), PRIMARY KEY(club,uid,kind)
);
CREATE TRIGGER sharika_club_open AFTER INSERT ON sharika_clubs BEGIN
 UPDATE sharika_users SET coins=coins-10000000 WHERE auth_uid=NEW.owner AND status='active' AND coins>=10000000;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'insufficient_coins') END;
 INSERT INTO sharika_club_members(uid,club,role) VALUES(NEW.owner,NEW.id,'Owner');
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 SELECT NEW.owner,'coins',-10000000,coins,'club_creation','club:'||NEW.id FROM sharika_users WHERE auth_uid=NEW.owner;
END;
CREATE TRIGGER sharika_club_member_cap BEFORE INSERT ON sharika_club_members BEGIN
 SELECT CASE WHEN (SELECT count(*) FROM sharika_club_members WHERE club=NEW.club)>=
 (SELECT CASE WHEN exp>=1000000000 THEN 1200 WHEN exp>=100000000 THEN 800 WHEN exp>=20000000 THEN 500 ELSE 300 END FROM sharika_clubs WHERE id=NEW.club)
 THEN RAISE(ABORT,'club_full') END;
END;
CREATE TRIGGER sharika_club_joined AFTER INSERT ON sharika_club_members BEGIN
 DELETE FROM sharika_club_requests WHERE uid=NEW.uid;
END;
CREATE TABLE sharika_club_gifts(
 event_id INTEGER PRIMARY KEY, term INTEGER NOT NULL, club INTEGER NOT NULL, uid TEXT NOT NULL, coins INTEGER NOT NULL,
 fifths INTEGER NOT NULL, sent TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX sharika_club_week ON sharika_club_gifts(club,sent,uid);
CREATE TRIGGER sharika_club_gift AFTER INSERT ON sharika_gift_events
WHEN NEW.sender_uid<>NEW.recipient_uid AND EXISTS(SELECT 1 FROM sharika_club_members WHERE uid=NEW.sender_uid)
BEGIN
 INSERT INTO sharika_club_gifts(event_id,term,club,uid,coins,fifths)
 SELECT NEW.id,(SELECT id FROM sharika_club_terms WHERE uid=NEW.sender_uid AND end_at IS NULL),club,uid,NEW.quantity*NEW.price_coins,NEW.quantity*NEW.price_coins*
 CASE WHEN (SELECT tab FROM sharika_gifts WHERE id=NEW.gift_id)=2 THEN 1 ELSE 5 END
 FROM sharika_club_members WHERE uid=NEW.sender_uid;
 UPDATE sharika_clubs SET exp=exp+NEW.quantity*NEW.price_coins WHERE id=(SELECT club FROM sharika_club_members WHERE uid=NEW.sender_uid);
END;
CREATE TABLE sharika_club_terms(
 id INTEGER PRIMARY KEY,club INTEGER NOT NULL,uid TEXT NOT NULL,start_at TEXT NOT NULL,end_at TEXT
);
CREATE UNIQUE INDEX sharika_club_open_term ON sharika_club_terms(uid) WHERE end_at IS NULL;
CREATE TRIGGER sharika_club_term_start AFTER INSERT ON sharika_club_members BEGIN
 INSERT INTO sharika_club_terms(club,uid,start_at) VALUES(NEW.club,NEW.uid,CURRENT_TIMESTAMP);
END;
CREATE TRIGGER sharika_club_term_end AFTER DELETE ON sharika_club_members BEGIN
 UPDATE sharika_club_terms SET end_at=CURRENT_TIMESTAMP WHERE uid=OLD.uid AND end_at IS NULL;
END;
CREATE TABLE sharika_club_weeks(club INTEGER,week TEXT,total_fifths INTEGER NOT NULL,PRIMARY KEY(club,week));
CREATE TABLE sharika_club_awards(club INTEGER,week TEXT,place INTEGER,uid TEXT NOT NULL,coins INTEGER NOT NULL CHECK(coins>0),PRIMARY KEY(club,week,place));
CREATE TRIGGER sharika_club_pay AFTER INSERT ON sharika_club_awards BEGIN
 UPDATE sharika_users SET coins=coins+NEW.coins WHERE auth_uid=NEW.uid;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'missing_recipient') END;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 SELECT NEW.uid,'coins',NEW.coins,coins,'club_weekly_reward','club:'||NEW.club||':'||NEW.week||':'||NEW.place FROM sharika_users WHERE auth_uid=NEW.uid;
END;
CREATE TABLE sharika_club_leaders(id INTEGER PRIMARY KEY,club INTEGER NOT NULL,uid TEXT NOT NULL,since TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER sharika_club_leader_open AFTER INSERT ON sharika_clubs BEGIN
 INSERT INTO sharika_club_leaders(club,uid) VALUES(NEW.id,NEW.owner);
END;
CREATE TABLE sharika_club_transfers(club INTEGER PRIMARY KEY,target TEXT NOT NULL);
CREATE TRIGGER sharika_club_leader_change AFTER UPDATE OF owner ON sharika_clubs BEGIN
 UPDATE sharika_club_members SET role='Member' WHERE club=NEW.id AND uid=OLD.owner;
 UPDATE sharika_club_members SET role='Owner' WHERE club=NEW.id AND uid=NEW.owner;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'invalid_owner') END;
 INSERT INTO sharika_club_leaders(club,uid) VALUES(NEW.id,NEW.owner);
 DELETE FROM sharika_club_transfers WHERE club=NEW.id;
END;
CREATE TRIGGER sharika_club_transfer_cleanup AFTER DELETE ON sharika_club_members BEGIN
 DELETE FROM sharika_club_transfers WHERE club=OLD.club AND target=OLD.uid;
END;
INSERT INTO sharika_cosmetics_catalog(id,kind,name,art_key,price_coins,active) VALUES
 ('medal_style:club-top-ten','medal_style','Weekly Club Top 10','gold',1,0),
 ('frame_style:club-top-five','frame_style','Weekly Club Top 5','royal-gold',1,0),
 ('entry_style:club-top-three','entry_style','Weekly Club Top 3','phoenix',1,0);
CREATE TRIGGER sharika_club_weekly_cosmetics AFTER INSERT ON sharika_club_awards
WHEN NEW.place BETWEEN 1 AND 10 BEGIN
 INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms)
 SELECT NEW.uid,id,'admin_grant','club-award:'||NEW.club||':'||NEW.week||':'||id,
 unixepoch(NEW.week,'+14 days')*1000 FROM sharika_cosmetics_catalog
 WHERE id='medal_style:club-top-ten' OR (NEW.place<=5 AND id='frame_style:club-top-five') OR (NEW.place<=3 AND id='entry_style:club-top-three')
 ON CONFLICT(auth_uid,item_id) DO UPDATE SET expires_at_ms=max(excluded.expires_at_ms,sharika_cosmetic_inventory.expires_at_ms);
END;
