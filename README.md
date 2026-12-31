# The Dive Den

Find scuba and snorkel spots across Florida: springs, wrecks and reefs, with depths, access notes a 5-day forecast and invites for dive friends.

It started in 2017 as a group project and was rebuilt in 2026. The site is plain HTML, CSS and JavaScript with no build step and no API keys.

## Run it

Serve the folder with any web server, for example `npx serve`, and open the address it prints.

## Change it

Before publishing a change to any script or style, run `python3 tools/stamp.py` so that visitors get the new files right away.

- **Dive spots:** edit `assets/js/sites.js`. Each spot has a position, depth range, experience level, short description and source link.
- **Email sign-ups:** run `setup/email-list.sql` once in Supabase. Addresses land in its private `subscribers` table. To send a note, import them into a service such as Resend, which adds the unsubscribe link.
- **Forecast:** [Open-Meteo](https://open-meteo.com) for the dates a visitor picks, up to 16 days ahead (waves about 9). It needs no key.
- **Warnings:** active alerts from the [National Weather Service](https://www.weather.gov/documentation/services-web-api), also without a key.
- **Dive friends and reviews:** create a free [Supabase](https://supabase.com) project, run `setup/database.sql` in its SQL editor, then put the project address and publishable key in `assets/js/config.js`. Until then the board and reviews say they open soon.
- **Dive shops:** `assets/data/shops.json`, from the Overture Maps Foundation. A final `1` marks a place listed as teaching scuba (59 of 368, from the same data or the business name). Many others teach too, so add the `1` when you confirm one. A second `1` after it means the data couldn't confirm the place is open.
- **Closed shops:** on the 25th of each month GitHub runs `tools/check_shops.py`, which takes out places Overture marks permanently closed and updates the date on the Shops page. It starts once this is on the main branch. It finds closures, not new shops. Overture can lag, so divers can also press "Report as closed", and a note shows once two people agree.
- **State reef records:** `assets/data/reefs.json`, from Florida Fish and Wildlife's Artificial Reef Program (deployments through May 2025, 8 to 130 feet).
- **Photos:** stored in `assets/photos`, with credits in `assets/js/photos.js`.

Positions are approximate and for planning only. Do not navigate by them.

## Credits

Map by [Leaflet](https://leafletjs.com) and [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster). Coastline from [Natural Earth](https://www.naturalearthdata.com). Type is Barlow and Kaushan Script, both under the SIL Open Font License.

## Pages

The site is one `index.html`. Each section has a `data-view` that says which page it belongs to (map, shops, friends, hunt or prep), and the address after `#` picks the page.

## Lobster and spearfishing rules

The seasons, limits and wildlife photo credits live in `CATCH` in `assets/js/app.js`. Rules were checked with Florida Fish and Wildlife on December 28, 2026. After the `RECHECK` date (July 1, 2027) the page stops saying what is open today. Check the rules again, then update the table, that date and the date shown on the page.

## Trip plans

Each dive spot has "Plan a trip" for one to seven days. People can ask for recommendations (one to four dives a day near that spot, two to start with, at or below the chosen experience level, deeper dive first) or type in their own dives. They can also add, swap or remove dives in the finished plan. `fillTrip` in `assets/js/app.js` makes the recommendations.

## Spring fees and amenities

`assets/js/springs.js` holds prices, hours and amenities for the 11 springs, checked December 29, 2026. Recheck them a few times a year using the link in each entry, then update `checked`. A `now` notice hides itself after its date. Morrison and Alexander Springs prices come from a spring guide, not the park, so confirm those first. Spots marked `cave: true` in `sites.js` are for certified cave divers only, and the trip planner never suggests them.

## Photos

`assets/js/photos.js` lists every photo with its credit and license. Photos marked ND have to stay unedited and uncropped. Photos marked NC (the Oriskany and one each of Looe Key and Sombrero Reef) can only be used while the site is free with no ads or sales, so take those out if that ever changes. Spots with no photo of their own show an example, always labeled as one.

## Caves

Spots marked `overhead: true` in `sites.js` show a cave warning that links to the caves section on Trip prep. If the spot a trip starts from is past the level someone picked, or is a cave dive, the planner asks before it plans anything.

## Drift dives

Spots with `drift: true` in `assets/js/sites.js` show up under "Drift dives only" and link to the drift diving section on Trip prep. Positions come from public dive guides (linked on each spot) and are approximate. Juno Ledge is estimated from a description, and sources disagree on The Tunnels, so check with a local charter.
