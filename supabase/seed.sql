-- Dev seed: 48 curated places across 6 cities + sample trips for test users (yigitregister1_dc98 & yigittest_7d2e).
-- Safe to re-run (idempotent) and safe on fresh local DBs where test auth.users don't exist.

insert into public.places (id, city, name, category, lat, lng, opening_hours, description, image_url, image_credit)
values
  -- Vienna (8)
  ('vie-albertina', 'Vienna', 'Albertina', 'museum', 48.2047, 16.3685, 'Mo-Su 10:00-18:00', 'Art museum with a large collection of graphic art and a view over the opera.', null, null),
  ('vie-stephansdom', 'Vienna', 'St. Stephen''s Cathedral', 'landmark', 48.2085, 16.3731, 'Mo-Su 06:00-22:00', 'The mosaic roof and south tower dominate the old town skyline.', null, null),
  ('vie-schoenbrunn', 'Vienna', 'Schönbrunn Palace', 'landmark', 48.1845, 16.3122, 'Mo-Su 08:30-17:30', 'Baroque summer palace with formal gardens and the Gloriette viewpoint.', null, null),
  ('vie-naschmarkt', 'Vienna', 'Naschmarkt', 'food', 48.1983, 16.3622, 'Mo-Sa 06:00-21:00', 'Long market street for produce, spices, and casual lunch stalls.', null, null),
  ('vie-prater', 'Vienna', 'Prater', 'park', 48.2167, 16.4, 'Mo-Su 00:00-24:00', 'Huge green park with the landmark Ferris wheel at its edge.', null, null),
  ('vie-kahlenberg', 'Vienna', 'Kahlenberg', 'viewpoint', 48.2764, 16.3333, null, 'Hilltop lookout over the Danube and the whole city.', null, null),
  ('vie-belvedere', 'Vienna', 'Belvedere', 'museum', 48.1915, 16.3809, 'Mo-Su 09:00-18:00', 'Palace gardens plus Klimt''s The Kiss in the upper gallery.', null, null),
  ('vie-donauinsel', 'Vienna', 'Donauinsel', 'activity', 48.229, 16.41, 'Mo-Su 00:00-24:00', 'Long island path for cycling, swimming, and sunset walks.', null, null),

  -- Lisbon (8)
  ('lis-belem', 'Lisbon', 'Belém Tower', 'landmark', 38.6916, -9.216, 'Tu-Su 09:30-18:00', 'Manueline tower on the riverfront, best seen early before the queues.', null, null),
  ('lis-jeronimos', 'Lisbon', 'Jerónimos Monastery', 'museum', 38.6979, -9.2063, 'Tu-Su 09:30-17:30', 'Cloisters with carved stonework a short walk from Belém Tower.', null, null),
  ('lis-alfama', 'Lisbon', 'Alfama', 'activity', 38.7118, -9.1304, null, 'Steep old-quarter lanes made for wandering without a plan.', null, null),
  ('lis-timeout', 'Lisbon', 'Time Out Market', 'food', 38.7071, -9.1459, 'Su-Th 10:00-23:00, Fr-Sa 10:00-00:00', 'Food hall with many of the city''s best kitchens under one roof.', null, null),
  ('lis-eduardo', 'Lisbon', 'Parque Eduardo VII', 'park', 38.7283, -9.1533, 'Mo-Su 06:00-24:00', 'Formal park with a long lawn framing the view down to the river.', null, null),
  ('lis-santa-luzia', 'Lisbon', 'Miradouro de Santa Luzia', 'viewpoint', 38.7118, -9.1298, null, 'Tiled terrace overlooking the rooftops and the Tagus.', null, null),
  ('lis-oceanario', 'Lisbon', 'Oceanário de Lisboa', 'activity', 38.7635, -9.0937, 'Mo-Su 10:00-20:00', 'Large aquarium with a central ocean tank and sea otters.', null, null),
  ('lis-maat', 'Lisbon', 'MAAT', 'museum', 38.6957, -9.1943, 'Tu-Su 10:00-19:00', 'Riverside art and architecture museum with a walkable curved roof.', null, null),

  -- Rome (8)
  ('rom-colosseum', 'Rome', 'Colosseum', 'landmark', 41.8902, 12.4922, 'Mo-Su 08:30-19:00', 'The amphitheatre and Roman Forum share one ticket; go at opening time.', null, null),
  ('rom-vatican', 'Rome', 'Vatican Museums', 'museum', 41.9065, 12.4536, 'Mo-Sa 08:00-20:00', 'Long gallery route ending at the Sistine Chapel.', null, null),
  ('rom-trevi', 'Rome', 'Trevi Fountain', 'landmark', 41.9009, 12.4833, null, 'Baroque fountain in a small square, quieter just after sunrise.', null, null),
  ('rom-trastevere', 'Rome', 'Trastevere', 'food', 41.8895, 12.4695, null, 'Cobbled neighbourhood for a slow dinner and late-night gelato.', null, null),
  ('rom-borghese', 'Rome', 'Villa Borghese', 'park', 41.9142, 12.4923, 'Mo-Su 00:00-24:00', 'Gardens, a lake rowboat, and the Galleria Borghese at the centre.', null, null),
  ('rom-gianicolo', 'Rome', 'Gianicolo', 'viewpoint', 41.8917, 12.4617, null, 'Terrace above Trastevere with a wide view over the domes.', null, null),
  ('rom-pantheon', 'Rome', 'Pantheon', 'landmark', 41.8986, 12.4769, 'Mo-Su 09:00-19:00', 'Intact Roman temple with an open oculus in the dome.', null, null),
  ('rom-cooking', 'Rome', 'Pasta making class', 'activity', 41.8955, 12.4705, null, 'Hands-on class in a Trastevere kitchen, usually with lunch included.', null, null),

  -- Paris (8)
  ('par-eiffel', 'Paris', 'Eiffel Tower', 'landmark', 48.8584, 2.2945, 'Mo-Su 09:30-23:00', 'Iron tower and Champ de Mars lawn; the sparkle starts after dark.', null, null),
  ('par-louvre', 'Paris', 'Louvre', 'museum', 48.8606, 2.3376, 'Mo, Th, Sa, Su 09:00-18:00, We, Fr 09:00-21:00', 'Enormous collection; pick two wings instead of trying to see it all.', null, null),
  ('par-montmartre', 'Paris', 'Montmartre', 'activity', 48.8867, 2.3431, null, 'Hilltop lanes, small studios, and the steps up to Sacré-Cœur.', null, null),
  ('par-luxembourg', 'Paris', 'Jardin du Luxembourg', 'park', 48.8462, 2.3372, 'Mo-Su 07:30-21:30', 'Formal gardens with chairs around the pond and a puppet theatre.', null, null),
  ('par-sacre-coeur', 'Paris', 'Sacré-Cœur', 'viewpoint', 48.8867, 2.3431, 'Mo-Su 06:00-22:30', 'Basilica dome with one of the widest views over Paris.', null, null),
  ('par-marais', 'Paris', 'Le Marais food walk', 'food', 48.8575, 2.3622, null, 'Falafel, bakeries, and covered passages in the old Jewish quarter.', null, null),
  ('par-orsay', 'Paris', 'Musée d''Orsay', 'museum', 48.86, 2.3266, 'Tu-Su 09:30-18:00', 'Impressionist paintings in a converted railway station.', null, null),
  ('par-seine', 'Paris', 'Seine river cruise', 'activity', 48.8584, 2.2936, 'Mo-Su 10:00-22:00', 'Hour-long boat loop past the islands and the major bridges.', null, null),

  -- Venice (8)
  ('ven-san-marco', 'Venice', 'St. Mark''s Square', 'landmark', 45.4342, 12.3388, null, 'The city''s main square, framed by the basilica and the campanile.', null, null),
  ('ven-doge', 'Venice', 'Doge''s Palace', 'museum', 45.4337, 12.3403, 'Mo-Su 09:00-19:00', 'Gothic palace with the Bridge of Sighs and the prison route.', null, null),
  ('ven-rialto', 'Venice', 'Rialto Market', 'food', 45.4408, 12.3358, 'Tu-Sa 07:30-12:00', 'Morning fish and produce market beside the Rialto bridge.', null, null),
  ('ven-gondola', 'Venice', 'Gondola ride', 'activity', 45.4348, 12.3358, 'Mo-Su 09:00-19:00', 'Short canal loop; agree the price and route before stepping in.', null, null),
  ('ven-accademia', 'Venice', 'Gallerie dell''Accademia', 'museum', 45.4312, 12.3284, 'Tu-Su 08:15-19:15', 'Venetian painting from Bellini to Tintoretto across the Grand Canal.', null, null),
  ('ven-giardini', 'Venice', 'Giardini della Biennale', 'park', 45.4282, 12.3573, 'Mo-Su 08:00-19:00', 'Leafy waterfront gardens that host the art biennale pavilions.', null, null),
  ('ven-campanile', 'Venice', 'Campanile di San Marco', 'viewpoint', 45.4341, 12.3391, 'Mo-Su 09:30-21:15', 'Tallest bell tower in the city, looking over the lagoon and rooftops.', null, null),
  ('ven-cicchetti', 'Venice', 'Cicchetti crawl', 'food', 45.439, 12.335, null, 'Small plates and a glass of wine standing at the bar, a few stops each.', null, null),

  -- Dolomites (8)
  ('dol-tre-cime', 'Dolomites', 'Tre Cime di Lavaredo', 'viewpoint', 46.6186, 12.3037, null, 'Three rock towers reached by a toll road and a loop trail.', null, null),
  ('dol-braies', 'Dolomites', 'Lago di Braies', 'park', 46.6946, 12.0854, null, 'Turquoise alpine lake with a flat hour-long circuit.', null, null),
  ('dol-seceda', 'Dolomites', 'Seceda', 'viewpoint', 46.6, 11.65, null, 'Ridgeline reached by cable car, with the Odle peaks behind it.', null, null),
  ('dol-siusi', 'Dolomites', 'Alpe di Siusi', 'activity', 46.55, 11.63, null, 'Europe''s largest high alpine meadow, made for easy walks.', null, null),
  ('dol-cortina', 'Dolomites', 'Cortina d''Ampezzo', 'landmark', 46.5376, 12.1357, null, 'Mountain town base for hikes, lifts, and espresso in the piazza.', null, null),
  ('dol-lumen', 'Dolomites', 'MMM Lumen', 'museum', 46.5275, 11.9105, 'Tu-Su 10:00-18:00', 'Mountain photography museum on the Kronplatz summit.', null, null),
  ('dol-rifugio', 'Dolomites', 'Rifugio lunch', 'food', 46.62, 12.3, null, 'Plate of dumplings and a view after a morning on the trail.', null, null),
  ('dol-funes', 'Dolomites', 'Val di Funes', 'park', 46.6433, 11.7267, null, 'Valley of meadows and wooden barns below the Odle range.', null, null)
on conflict (id) do nothing;

do $$
declare
  v_user1 uuid := 'dc98b95b-979d-47ab-9c57-362e3350ed4e'; -- yigitregister1_dc98
  v_user2 uuid := '7d2e9936-6475-4d47-9d57-2d2538d02571'; -- yigittest_7d2e
begin
  if not exists (select 1 from auth.users where id = v_user1)
     or not exists (select 1 from auth.users where id = v_user2) then
    raise notice 'Skipping dev trip seed: test auth.users not present.';
    return;
  end if;

  insert into public.trips (id, name, city, country, start_date, end_date, invite_code, created_by)
  values
    ('00000000-0000-4000-8000-000000000001', 'Paris Spring', 'Paris', 'France', '2027-05-14', '2027-05-18', 'PARI27', v_user1),
    ('00000000-0000-4000-8000-000000000002', 'Venice Getaway', 'Venice', 'Italy', '2027-06-02', '2027-06-06', 'VENI27', v_user1),
    ('00000000-0000-4000-8000-000000000003', 'Dolomites Hike', 'Dolomites', 'Italy', '2027-07-20', '2027-07-24', 'DOLO27', v_user2),
    ('00000000-0000-4000-8000-000000000004', 'Lisbon Escape', 'Lisbon', 'Portugal', null, null, 'LISB27', v_user1),
    ('00000000-0000-4000-8000-000000000005', 'Vienna Autumn', 'Vienna', 'Austria', '2027-10-03', '2027-10-07', 'VIEN27', v_user2),
    ('00000000-0000-4000-8000-000000000006', 'Rome Reunion', 'Rome', 'Italy', '2026-04-12', '2026-04-16', 'ROME26', v_user1)
  on conflict (id) do nothing;

  -- Share 5 trips between both test users (leave Dolomites for v_user2 only so join_trip_by_code can be tested with DOLO27)
  insert into public.trip_members (trip_id, user_id)
  values
    ('00000000-0000-4000-8000-000000000001', v_user2),
    ('00000000-0000-4000-8000-000000000002', v_user2),
    ('00000000-0000-4000-8000-000000000004', v_user2),
    ('00000000-0000-4000-8000-000000000005', v_user1),
    ('00000000-0000-4000-8000-000000000006', v_user2)
  on conflict (trip_id, user_id) do nothing;
end $$;
