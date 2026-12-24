-- What kind of venue is on the launch list, and where. Additive only; every column may be empty.
alter table public.waitlist
  add column if not exists name text check (char_length(name) <= 120),
  add column if not exists venue_name text check (char_length(venue_name) <= 120),
  add column if not exists venue_type text check (venue_type in ('hotel', 'hotel_chain', 'event_venue', 'restaurant', 'other')),
  add column if not exists chain_size text check (chain_size in ('2-3', '4-5', '6-10', '10+')),
  add column if not exists country text check (char_length(country) <= 120),
  add column if not exists city text check (char_length(city) <= 120);
