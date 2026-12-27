CREATE TABLE videos (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  file        TEXT NOT NULL UNIQUE,
  size        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE playlists (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE groups (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

-- which videos are in which playlists
CREATE TABLE playlist_videos (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  video_id    TEXT    NOT NULL REFERENCES videos(id)    ON DELETE CASCADE,
  PRIMARY KEY (playlist_id, video_id)
);

-- which playlists are in which groups
CREATE TABLE group_playlists (
  group_id    INTEGER NOT NULL REFERENCES groups(id)    ON DELETE CASCADE,
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, playlist_id)
);

INSERT INTO videos (id, title, file) VALUES
  ('5666-01-hash-01', '01 # 01 Rebbe Rashab 5666-ס"ו', '5666_01_#_01.mp3'),
  ('5666-01-01', '01 01 Rebbe Rashab 5666-ס"ו', '5666_01_01.mp3'),
  ('5666-01-02', '01 02 Rebbe Rashab 5666-ס"ו', '5666_01_02.mp3');

INSERT INTO playlists (id, name) VALUES (1, '5666-ס"ו');
INSERT INTO groups (id, name) VALUES (1, 'Rebbe Rashab');

INSERT INTO playlist_videos (playlist_id, video_id) VALUES
  (1, '5666-01-hash-01'), (1, '5666-01-01'), (1, '5666-01-02');
INSERT INTO group_playlists (group_id, playlist_id) VALUES (1, 1);
