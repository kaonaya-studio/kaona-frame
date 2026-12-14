-- Kaona Darkroom on-device catalog database (SQLite). Migration 1.
-- Applied by tauri-plugin-sql at start-up (see src-tauri/src/lib.rs).
-- The browser build keeps the same records in localStorage (src/db/local-db.js).

create table if not exists photos (
  id              text primary key,
  file_path       text not null unique,
  file_name       text not null,
  folder          text not null,
  format          text not null default 'JPEG',
  dng_compression integer,
  preview_path    text,
  thumb_path      text,
  width           integer not null default 0,
  height          integer not null default 0,
  file_size       integer not null default 0,
  captured_at     integer not null default 0,
  added_at        integer not null,
  camera_make     text,
  camera_model    text,
  lens_model      text,
  focal_length    real,
  aperture        real,
  shutter_speed   text,
  iso             integer,
  rating          integer not null default 0,
  flag            integer not null default 0,
  color_label     text not null default 'none',
  develop_json    text,
  history_json    text,
  snapshots_json  text,
  updated_at      integer not null
);
create index if not exists photos_folder_idx on photos (folder);
create index if not exists photos_captured_idx on photos (captured_at desc);
create index if not exists photos_rating_idx on photos (rating desc);

create table if not exists folders (
  path         text primary key,
  name         text not null,
  added_at     integer not null,
  last_scan_at integer,
  photo_count  integer not null default 0
);

create table if not exists collections (
  id         text primary key,
  name       text not null,
  kind       text not null default 'user',
  created_at integer not null,
  updated_at integer not null
);

create table if not exists collection_items (
  collection_id text not null references collections(id) on delete cascade,
  photo_id      text not null references photos(id) on delete cascade,
  added_at      integer not null,
  primary key (collection_id, photo_id)
);

create table if not exists presets (
  id          text primary key,
  name        text not null,
  category    text not null default 'user',
  recipe_json text not null,
  xmp_text    text,
  cube_path   text,
  updated_at  integer not null,
  deleted_at  integer,
  synced_at   integer
);

create table if not exists settings (
  key   text primary key,
  value text not null
);
