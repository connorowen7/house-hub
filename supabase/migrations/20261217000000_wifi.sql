-- Wi-Fi name and password, kept in house_secret so only joined housemates can read or edit them.
-- The TV's display role can't read house_secret, so the password never reaches the TV.

alter table public.house_secret
  add column if not exists wifi_name text,
  add column if not exists wifi_password text;
