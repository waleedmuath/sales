-- Sound system: the speakers of a branch are grouped in zones (hall, terrace), each played by a device.
-- `audio` is the setup (tracks, playlists, zones), `audio_live` what every zone is doing now (playing, volume, playlist).
ALTER TABLE branches ADD COLUMN audio TEXT;
ALTER TABLE branches ADD COLUMN audio_live TEXT;
ALTER TABLE branches ADD COLUMN audio_rev INTEGER NOT NULL DEFAULT 1;

-- What each zone's player last said it was playing. It changes every few seconds, so it is not part of audio_rev.
CREATE TABLE audio_status (
  branch_id TEXT NOT NULL,
  zone INTEGER NOT NULL,
  track_id TEXT,
  playing INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  ts INTEGER NOT NULL,
  PRIMARY KEY (branch_id, zone)
);
