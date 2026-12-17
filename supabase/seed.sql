-- Starter data for the house. Run once after the migration (SQL editor, or `supabase db reset`).
-- The last statement prints the join code (for phones) and the display token (for the TV link).

do $$
declare
  h uuid := '00000000-0000-0000-0000-000000001728';
  aaron uuid;
  connor uuid;
begin
  insert into public.house (id, name) values (h, '1728 House')
  on conflict (id) do nothing;

  insert into public.house_secret (house_id, join_code)
  values (h, upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6)))
  on conflict (house_id) do nothing;

  -- Housemates. Anyone else adds themselves the first time they open the app.
  insert into public.person (house_id, name, color) values (h, 'Aaron', '#3b82f6') returning id into aaron;
  insert into public.person (house_id, name, color) values (h, 'Connor', '#f97316') returning id into connor;

  insert into public.chore (house_id, name, frequency, notes) values
    (h, 'Air vent across Aaron''s room', 'monthly', null),
    (h, 'Power wash the patio', 'monthly', null),
    (h, 'Wipe ivory couch', 'monthly', 'Bucket, wet rag, then dry'),
    (h, 'Deep clean oven', 'monthly', null),
    (h, 'Wipe microwave inside and out', 'monthly', null),
    (h, 'Clean air fryer', 'monthly', 'Remove the parts'),
    (h, 'Descale dishwasher', 'monthly', 'Use a descaler product'),
    (h, 'Organize and wipe cupboards', 'monthly', null),
    (h, 'Wipe fridge', 'weekly', null),
    (h, 'Vacuum and hot mop house', 'weekly', null),
    (h, 'Aaron and Connor''s bathroom', 'weekly', null),
    (h, 'Organize pantry, check expiry dates', 'weekly', null);

  insert into public.fun_item (house_id, title) values
    (h, 'Bake banana bread'),
    (h, 'Buy a living room rug on Marketplace'),
    (h, 'Wine glasses'),
    (h, 'Clean cars in the driveway #noshirts #hotboycarwash');

  insert into public.dinner_idea (house_id, name)
  select h, unnest(array[
    'Tacos', 'Stir-fry', 'Homemade pizza', 'Chili', 'Chicken curry', 'Burrito bowls',
    'Pasta bake', 'Fajitas', 'Ramen night', 'Breakfast for dinner', 'Spaghetti bolognese',
    'Burgers', 'Fried rice', 'Butter chicken', 'Nachos', 'Sausage sizzle', 'Roast chicken and veg',
    'Shepherd''s pie', 'Quesadillas', 'Teriyaki salmon', 'Pad thai', 'Lasagne', 'Poke bowls',
    'Chicken schnitzel', 'Mac and cheese', 'Soup and toasties', 'Korean BBQ bowls', 'Pesto pasta',
    'Loaded baked potatoes', 'Souvlaki wraps'
  ]);
end $$;

select h.name, s.join_code, s.display_token
from public.house h join public.house_secret s on s.house_id = h.id;
