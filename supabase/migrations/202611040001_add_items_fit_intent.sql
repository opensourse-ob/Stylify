alter table public.items
  add column fit_intent text not null default 'regular'
  constraint items_fit_intent_check
  check (fit_intent in ('fitted', 'regular', 'relaxed', 'oversized'));

update public.items
set fit_intent = case id
  when 'ivory_fitted_tee' then 'fitted'
  when 'top_007' then 'fitted'
  when 'gray_sweater' then 'oversized'
  when 'forest_green_striped_oversized_long_sleeve' then 'oversized'
  when 'oversized_chocolate_leather_jacket' then 'oversized'
  when 'oversized_red_plaid_shirt' then 'oversized'
  when 'bottom_001' then 'relaxed'
  when 'ripped_wideleg_jeans' then 'relaxed'
  when 'blue_denim_bermuda_shorts' then 'relaxed'
  else fit_intent
end
where id in (
  'ivory_fitted_tee',
  'top_007',
  'gray_sweater',
  'forest_green_striped_oversized_long_sleeve',
  'oversized_chocolate_leather_jacket',
  'oversized_red_plaid_shirt',
  'bottom_001',
  'ripped_wideleg_jeans',
  'blue_denim_bermuda_shorts'
);
