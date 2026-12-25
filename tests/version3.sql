-- Made by version 0.3.0: a purchase in baht, one in kyat, a sale at a lower price, one return.
PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;
CREATE TABLE batch (
	id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES item(id),
	request_key TEXT NOT NULL UNIQUE, at INTEGER NOT NULL DEFAULT (unixepoch()),
	qty INTEGER NOT NULL CHECK (qty > 0), remaining INTEGER NOT NULL CHECK (remaining BETWEEN 0 AND qty),
	currency TEXT NOT NULL CHECK (currency IN ('THB','MMK')),
	cost_cents INTEGER NOT NULL CHECK (cost_cents >= 0),
	rate_milli INTEGER NOT NULL CHECK (rate_milli > 0),
	extra INTEGER NOT NULL CHECK (extra >= 0),
	total INTEGER NOT NULL, value INTEGER NOT NULL CHECK (value >= 0));
INSERT INTO "batch" VALUES(1,1,'k',1798182659,10,9,'THB',10000,130000,5000,135000,121500);
INSERT INTO "batch" VALUES(2,2,'k2',1798182659,4,4,'MMK',700000,1000,0,28000,28000);
CREATE TABLE comeback (
	id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
	line_id INTEGER NOT NULL REFERENCES sale_line(id), qty INTEGER NOT NULL,
	refund INTEGER NOT NULL, cost INTEGER NOT NULL);
INSERT INTO "comeback" VALUES(1,1798182659,1,1,17500,13500);
CREATE TABLE item (
	id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE,
	size TEXT NOT NULL COLLATE NOCASE, colour TEXT NOT NULL COLLATE NOCASE,
	price INTEGER NOT NULL CHECK (price >= 0), code TEXT NOT NULL DEFAULT '' COLLATE NOCASE, UNIQUE (name, size, colour));
INSERT INTO "item" VALUES(1,'Shirt','M','',18000,'A1');
INSERT INTO "item" VALUES(2,'Longyi','','',15000,'');
CREATE TABLE missed (
	id INTEGER PRIMARY KEY, seller TEXT NOT NULL, at INTEGER NOT NULL,
	UNIQUE (seller, at));
CREATE TABLE pause (
	id INTEGER PRIMARY KEY, from_at INTEGER NOT NULL, to_at INTEGER NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('asleep','stopped')));
CREATE TABLE rate (
	id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
	buy_milli INTEGER NOT NULL CHECK (buy_milli > 0),
	sell_milli INTEGER CHECK (sell_milli > 0));
CREATE TABLE sale (
	id INTEGER PRIMARY KEY, seller TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE,
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','cancelled')),
	sent_at INTEGER NOT NULL DEFAULT (unixepoch()), closed_at INTEGER,
	total INTEGER, received INTEGER);
INSERT INTO "sale" VALUES(1,'a','o','paid',1798182659,1798182659,35000,40000);
CREATE TABLE sale_line (
	id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sale(id),
	item_id INTEGER NOT NULL REFERENCES item(id), name TEXT NOT NULL,
	price INTEGER NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0),
	returned INTEGER NOT NULL DEFAULT 0 CHECK (returned BETWEEN 0 AND qty));
INSERT INTO "sale_line" VALUES(1,1,1,'Shirt, M',18000,2,1);
CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO "setting" VALUES('code','6c909e32a16455bc');
INSERT INTO "setting" VALUES('first_start','1798182658');
INSERT INTO "setting" VALUES('last_beat','1798182658');
CREATE TABLE taken (
	id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batch(id),
	line_id INTEGER REFERENCES sale_line(id),
	qty INTEGER NOT NULL CHECK (qty > 0), cost INTEGER NOT NULL,
	back_qty INTEGER NOT NULL DEFAULT 0 CHECK (back_qty BETWEEN 0 AND qty),
	back_cost INTEGER NOT NULL DEFAULT 0);
INSERT INTO "taken" VALUES(1,1,1,2,27000,1,13500);
CREATE TABLE write_off (
	id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
	item_id INTEGER NOT NULL REFERENCES item(id), qty INTEGER NOT NULL CHECK (qty > 0),
	reason TEXT NOT NULL, cost INTEGER NOT NULL);
CREATE INDEX batch_item ON batch(item_id);
CREATE INDEX sale_status ON sale(status);
CREATE INDEX line_sale ON sale_line(sale_id);
CREATE INDEX line_item ON sale_line(item_id);
CREATE INDEX taken_line ON taken(line_id);
COMMIT;
PRAGMA user_version = 3;
