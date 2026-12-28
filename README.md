# The Dive Den

Find scuba and snorkel spots across Florida: springs, wrecks and reefs, with depths, access notes and marine forecasts.

It started in 2017 as a group project and was rebuilt in 2026. The site is plain HTML, CSS and JavaScript with no build step and no API keys.

## Run it

Serve the folder with any web server, for example `npx serve`, and open the address it prints.

## Change it

- **Dive spots:** edit `assets/js/sites.js`. Each spot has a position, depth range, experience level, short description and source link.
- **Email sign-ups:** paste your form service's address into `assets/js/config.js`. The form stays closed until you do.
- **Photos:** loaded from the Wikipedia page named in each spot's `wiki` field.

Positions are approximate and for planning only. Do not navigate by them.

## Credits

Map by [Leaflet](https://leafletjs.com) and [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster). Coastline from [Natural Earth](https://www.naturalearthdata.com). Type is Barlow and Kaushan Script, both under the SIL Open Font License.
