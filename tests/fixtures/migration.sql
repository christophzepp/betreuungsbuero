-- Synthetic subset shaped like server/src/database/index.js and documents/schema.js.
-- No live data and no automatic claim that every legacy column is approved.
CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT NOT NULL,password_hash TEXT NOT NULL,allow_online INTEGER NOT NULL);
CREATE TABLE cases(id TEXT PRIMARY KEY,label TEXT,created_by INTEGER REFERENCES users(id),stammdaten_json TEXT NOT NULL);
CREATE TABLE case_doku_entries(id TEXT PRIMARY KEY,case_id TEXT REFERENCES cases(id),data_json TEXT NOT NULL);
CREATE TABLE case_access(user_id INTEGER REFERENCES users(id),case_id TEXT REFERENCES cases(id),PRIMARY KEY(user_id,case_id));
CREATE TABLE doc_files(id TEXT PRIMARY KEY,case_id TEXT REFERENCES cases(id),size INTEGER,sha256 TEXT,storage_relpath TEXT);
CREATE TABLE doc_versions(id TEXT PRIMARY KEY,file_id TEXT REFERENCES doc_files(id),version INTEGER,size INTEGER,sha256 TEXT,storage_relpath TEXT);
CREATE TABLE office_json(key TEXT PRIMARY KEY,data_json TEXT NOT NULL);
CREATE TABLE intake_files(id TEXT PRIMARY KEY,data BLOB NOT NULL);
CREATE TABLE exact_values(id INTEGER PRIMARY KEY,absent TEXT,empty TEXT,unicode TEXT,large_integer INTEGER,real_number REAL,opaque TEXT);
