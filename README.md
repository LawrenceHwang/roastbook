# Roastbook

A browser-based home roasting journal and consumption planner, built with React, TypeScript and Vite. Use the Node.js 26 LTS line, version 26.15.1 or newer. The project declares npm 12.2.3. If you use nvm, run `nvm use` to select the version in `.nvmrc`.

## Start

```sh
npx --yes npm@12.2.3 ci
npm run dev
```

Open [Roastbook](http://127.0.0.1:5184/). Stay on the same browser and address to keep using the same journal. For a static build use `npm run build` and serve `dist/` at the site root. For GitHub Pages, [pages.yml](.github/workflows/pages.yml) tests, builds from `main` using the configured Pages base path, and deploys `dist/`. Use `npm test` to run the inventory and log import tests.

## Using the journal

- **Overview** shows all remaining roasted coffee, including resting batches. Supply in days divides this total by the daily dose. The chart shows the end of each day after expected consumption. Point to a bar for its exact balance.
- **Roast log** holds weighed batches. Click a batch to see its profile, roast curve, remaining coffee and notes. Choose Log roast to enter a batch manually or import a completed Nano 7 .klog. Check the green weight against the scale and enter the roasted weight. The importer uses the BOOST setting as its initial estimate. It uses the last first-crack entry and plots aligned mean temperature and RoR samples from heating, excluding the cooling transition.
- **Green beans** tracks each lot separately. Edit a lot to correct the current balance or use Restock to add a delivery. Logged roasts subtract their recorded green weight. If you import historical batches, reconcile the on-hand weight afterwards. The reorder date uses the first incomplete planned roast within 365 days and the lead time in your plan.
- **Planner** previews changes to the two daily doses, active coffee lot, roast size, weight loss, rest, lead time and weekly batch counts. Use One-off changes to move or skip individual dates. Save plan to keep changes. Planned yield is green weight multiplied by the fraction remaining after weight loss. The planner only schedules whole batches with enough beans. Scheduled batches never enter actual inventory automatically.
- **Log consumption** replaces the estimate for a date with the total daily use. Enter zero for a day away. Actual use is deducted immediately. Otherwise daily use comes out at day end, starting with the oldest ready batch. The forecast counts any shortfall as uncovered and never draws it from resting coffee later. All dates use the device’s local calendar.

## Initial data and storage

New journals start empty with an editable plan. Use **Green beans** to rename the first lot and set its opening weight. The [sample journal](http://127.0.0.1:5184/?demo=1) uses fictional data and simulated curves. It runs in memory, ignores saved journals and resets on reload. Use this mode for public screenshots and demos.

Keep personal logs, profiles, backups, configuration files and exports outside this repository. In particular, Vite copies files from `public/` into production even when Git ignores them. Publish only a fresh build from a clean checkout. Do not share your existing browser journal or an exported JSON backup.

The app stores edits in browser local storage. It has no account, server database or automatic connection to the roaster. Use **Settings and backup** to export or restore JSON. Back up regularly, particularly before clearing browser data or changing browser, host or port. Space is limited by the browser. A failed save is reported in the app.


## Dependency checks

Run `npx --yes npm@12.2.3 run check:security` to check known advisories (including development packages), registry signatures, and newer direct releases. Use `npm outdated --all` to inspect indirect dependencies. Review new major versions against the parent package’s supported range.

The lockfile fixes the dependency tree. The project disables dependency lifecycle scripts and saves exact versions for new packages. Explicit commands such as `npm test` and `npm run build` still work. Repeat the checks after updating dependencies or changing Node versions.
