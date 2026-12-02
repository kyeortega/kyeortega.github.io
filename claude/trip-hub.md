# PlanPort (Trip Hub): instructions for Claude

PlanPort lives at `trips/index.html` (kyeorte.com/trips). Trips are stored in Supabase
(project ref in `trips/config.js`), table `trips`: one row per trip, columns `id`, `user_id`,
`data` (jsonb). Find a trip with `data->>'name'` (for example `Spain '28`). Rows whose id starts
with `__` are app settings (`__been`, `__people`, `__wish`, `__bak_*`): never touch them.

Write changes with SQL that edits only the keys you need (`jsonb_set`, `||`). Never rewrite the
whole `data` blob, because the app and other people may have edited it since you read it.

## Trip data

- Trip: `name`, `state` (main country or state), `also` (other countries or states), `cities`,
  `start`, `end` (YYYY-MM-DD), `region` (`florida` | `states` | `international`), `status`.
- `days[]`, one per date: `{date, title, startTime "HH:MM", start:{name,lat,lng}, end:{name,lat,lng}, endMode?}`.
  `start` and `end` are where the day begins and ends (lodging, airport, cruise terminal).
  Use `lat: null` when the location isn't known yet.
- `places[]`: `{id, name, kind, lat, lng, day, order?, duration (min), cost?, ticket?, open?, close?,
  fixed? "HH:MM", note?, reddit?, redditNote?}`. `day: 0` means not on a day yet (the Places pool).
  `kind` is one of `tourist`, `gem`, `food`, `coffee`, `shop`, `event`, `other`.
- `notes[]`: `{id, day, text, by:"Claude", byEmail:"", at}`. Use these for advice that isn't a place.
- `reservations[]`: `{type: flight|lodging|car|ticket, title, when, conf?, cost?, note?}`.
- `reddit`: `{status: pending|done|failed, at, count, note?}`. The app shows a spinner while
  `pending` and hides it at `done`.

## Day titles: how PlanPort reads them

- A leading flag or emoji (🇪🇸, 🇲🇦, 🌊) appears on that day's chip in the date row.
- A title containing "At sea", 🌊 or 🚢 marks a **sea day**. It shows as a slim 🌊 chip in the
  date row (tap it for the ship notes), gets no place suggestions, and is left out of the Places
  pool.
- Trips longer than 14 days get Week 1, Week 2… tabs above the date row automatically.
- Keep titles short: `🇪🇸 Cádiz (Seville) · 7am–7pm`, `🌊 At sea`, `🇵🇹 Lisbon · disembark 7am`.

## Setting up a trip by type

**Short trip (1–7 days)**: one day per date. Set each day's `start` and `end` to the lodging
(the airport on arrival and departure days) so drive times work.

**Long trip (8+ days)**: same as a short trip. The date row scrolls sideways automatically. Give
days titles (city or theme) so they're easy to tell apart.

**Flights**: add each leg to `reservations` (`type: "flight"`, `title` with the airline and
flight number, `when` with the date and times). On arrival and departure days, set the day's
`start` or `end` to the airport and `startTime` to about an hour after landing. Flights booked
through the cruise line or a third party often arrive later; when they do, update the trip
`start`/`end` and add the extra days.

**Cruise**: get the itinerary from the cruise line's newest email. Itinerary-change emails
replace the original confirmation, so check for those first. Then:
1. Look up each port's cruise terminal: the cruise line's port-directions page first, then the
   port authority. Note whether it's a dock or a tender, and whether you can walk out (some
   industrial ports, like Casablanca, require a shuttle or taxi). Add one day per date. Port days:
   `title` = flag + port + ship hours, `startTime` = arrival + 30 min (time to get off the ship),
   `start` and `end` = `{name, addr, lat, lng}` of the **terminal** (not the city center). Sea days: `title` = `🌊 At sea`
   and `start`/`end` = `{name: "<ship name>", lat: null, lng: null}`.
2. Add pre- and post-cruise hotel days as normal city days (lodging as `start`/`end`).
3. Add an all-aboard stop as the last place on every port day: `id` = `aboard-<day>`,
   `name` = `All aboard · <terminal>`, `kind: "other"`, terminal `lat`/`lng`/`addr`, `order: 99`,
   `duration: 0`, `fixed` = 30 min before the ship leaves. On embarkation day, use
   `Check in for the cruise · <terminal>` with `fixed` = check-in cutoff (90 min before
   departure unless the eDocs say otherwise). PlanPort then works out when to leave the last
   stop and flags any day that runs late.

**International trips**: PlanPort shows live exchange rates (USD base) in the trip header,
using the `CUR` country→currency map in `trips/index.html`. If a trip uses a country that isn't in
`CUR`, add it. Also add trip-wide notes (`day: 0`):
- one money note for the whole trip: today's rates (dated, because they'll move), always pay in
  local currency when a card machine or ATM offers dollars, a no-foreign-fee Visa or Mastercard as
  backup to Amex, and bank ATMs rather than airport exchange counters
- one note per country with travel tips: cash vs cards, tipping norms, closed currencies (for
  example the Moroccan dirham), dress codes for religious sites, scams and pickpocket hotspots,
  plug type and voltage, and holidays or events on the trip dates
- on a port day in a country with special money rules, a short day note repeating the key rule

## "Reddit favorites" steps

Use these when Kye's request comes from the PlanPort button ("find Redditors' favorite places").

1. Read the trip (name, countries, `cities`, `days` with titles, `reservations`).
2. Research what Redditors actually recommend (r/travel, the country and city subreddits, and
   r/Cruise for cruise ports). Search each city or port separately.
3. Choose places that fit the real trip:
   - **Cruise port days**: only places you can reach and get back from before the ship leaves,
     with a buffer of at least an hour. Start each `redditNote` with `Day N · Port`.
   - **Sea days**: no places. Instead, add one `note` per sea day with ship tips: Reddit-favorite
     restaurants, bars and shows on that ship, what to book ahead, and dress codes.
   - **Pre- and post-cruise or city days**: normal city picks.
   - Check local holidays and events on the trip dates (for example Holy Week in Spain) and
     mention them in the notes for the affected places.
4. Usually add 9–16 places. Each one gets `id` = `rd-<slug>`, `reddit` = rank (1 = most loved),
   `redditNote` = one or two plain sentences on why Redditors love it plus a practical tip,
   `lat`/`lng`, `kind`, `duration`, `cost` when known, `ticket: true` if it needs booking ahead,
   and `day: 0`.
5. Replace any older `rd-*` places that are still unplaced (`day: 0`). Leave places Kye has
   already put on a day alone.
6. Put the **free** picks (`cost: 0`) straight onto the day they fit best, after anything
   already on that day (`order` continues from the day's last place). Never use a sea day. If
   two free picks are either/or on the same day (for example a long day trip versus staying
   near port), place the higher-ranked one, leave the other at `day: 0`, and say in its
   `redditNote` that it's the backup. Paid picks stay at `day: 0` so Kye can decide on cost.
7. **Beyond Reddit (do this every time, the way Georgia '26 was planned):** for each day or
   port, also add local gems and highly rated places from `places_search` (Google data):
   - Only places rated **4.6★ or higher** with a solid number of reviews (aim for 300+; say so
     when it's fewer). A famous place below 4.6 can go in only as a labeled exception.
   - Check the hours **for that weekday** and drop anything closed that day or opening after
     you'd leave (on a cruise, after all-aboard). Say what you dropped and why.
   - Favor Kye's tastes: regional food that's affordable and unique, local coffee roasters,
     markets, small viewpoints, and places away from the tourist strip.
   - Use `id` = `lg-<slug>`, the coordinates from `places_search`, `open`/`close` for that day,
     and a `note` that starts with `Day N · Port/City. ★4.7 Google (1,200+).`, then one line on
     why locals like it, the hours, and a practical tip. No `reddit` field on these.
   - Free ones go on their best-fit day (step 6 rule); the rest stay at `day: 0`.
8. Set `reddit` to `{"status":"done","at":<now>,"count":N}`. If you can't finish, set
   `{"status":"failed","note":"<short reason>"}` so the app stops waiting.

## Kye's PlanPort preferences

- No redundancy: each action lives in one place (no duplicate buttons or menu items).
- Explanations go behind a small ⓘ info button, not in hint paragraphs.
- Short choice lists use a row of icon tiles instead of a dropdown.
- Trip names: U.S. trips `State 'YY`, Florida trips `City 'YY`, international trips `Country 'YY`.
- Test UI changes at phone width (about 390 px) before pushing; she mostly uses her phone.
