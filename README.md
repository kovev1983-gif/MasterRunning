<img src="public/favicon.svg" alt="MasterRunning" width="96" height="96">

# MasterRunning

This branch prepares the domain transition. See the [cutover and rollback checklist](docs/domain-transition.md) before building for distribution.

MasterRunning is a bilingual running app for individuals, clubs and teams. Log your runs, plan a group start on the map and compare how two teams are progressing towards the finish. The same interface works in a browser and in the mobile clients.

<p align="center">
  <img src="docs/images/dashboard.png" width="30%" alt="Personal weekly distance and cumulative team scores">
  <img src="docs/images/forecast.png" width="30%" alt="East vs West with observed results and a dashed projection to the finish">
  <img src="docs/images/profile.png" width="30%" alt="Runner profile with the Russian and English language switch">
</p>

Open **Race calendar** for upcoming public races. Use **Group challenges** for competitions between runners, teams or groups. The calendar icon in the top bar opens your own training schedule.

## Try a team challenge

Run the demo with **Node.js 22.18 or newer** and npm. The project has been tested with Node.js 24.

```sh
npm ci
npm run dev
```

Open the [English demo](http://127.0.0.1:5177/?demo=1&lang=en) or the [Russian demo](http://127.0.0.1:5177/?demo=1&lang=ru). The demo uses sample runners in browser storage. It requires no account, provider credentials or database.

1. Open **Group challenges** and select **East vs West**. Swipe across the challenge tiles or use the arrow keys to switch.
2. Select a date on the chart to see the scores. The solid lines show recorded results. The dashed lines extend to the projected finish.
3. Select a team in the standings to see how its members contributed. The details button opens the rules and entry options.

## What runners can do

- Track distance, moving time, pace, goals and training history. Switch between daily bars and cumulative lines.
- Plan routes and group runs, share starting points and check the personal calendar.
- Create public or private groups, invite runners, chat and set up team challenges using group attributes such as region or department.
- Compare results within one club or across several groups. Score by distance, time, run count, pace or participation.
- Import workouts from files. Optional connections include COROS, Strava, Android Health Connect and Apple Health. The available connections depend on device support, provider approval and server configuration.

![Active runners, total distance, weekly activity and each runner’s share of the group distance](docs/images/group-activity.png)

The activity dial shows the share of group members who logged a qualifying run this week or month. The percentage beside each runner is their share of the **whole group’s distance**, including members outside the four visible rows. If a complete public history is unavailable, the daily chart shows a dash. The period total follows the existing leaderboard rules.

### How the forecast works

For distance and duration, MasterRunning divides the score by elapsed calendar days, including today and rest days, then multiplies by the challenge length. For example, 40 km in the first 5 days of a 14-day challenge projects to **112 km**. This assumes a constant rate. Early estimates are sensitive to a single run.

Whole-run counts are rounded, pace carries forward at its current value and participation is capped at 100%. First-to-target challenges compare the projected day each team reaches the goal. Shared goals have a joint forecast. Official results take precedence. A projection never changes the recorded standings.

## Run the account server

```sh
npm run build
npm start
```

Open [the local app](http://127.0.0.1:4187/?lang=en) and create a local account. The server binds to the loopback interface and stores data in `.data/account-db` using PGlite. Set `VIRGIN42_DATABASE_URL` in the server process environment to use PostgreSQL. See [the configuration template](.env.example) for optional settings.

Local sign-in works without email delivery. Password recovery requires SMTP. Watch providers and the optional AI assistant require separate configuration. Keep credentials on the server. Values prefixed with `VITE_` are included in browser builds.

### Languages

Choose **Русский** or **English** on the sign-in screen or in **Profile → Language**. Russian is the default. The preference is saved on that device. An explicit `?lang=en` or `?lang=ru` overrides the saved choice for that link. The local [English catalogue](src/domain/en.json) translates interface text. Runner names, posts, private notes and custom group labels retain their original wording.

### Maps

The source bundle includes the world overview map and [data credits](public/sources.html). Detailed map tiles need network access. A local address and park index is optional. Coordinate lookup and choosing a point on the map work without the index. To build the regional index from OpenStreetMap extracts, run these commands from the project root with Python and `osmium` installed.

```sh
python public/build-start-addresses.py
python public/build-start-reverse.py
```

The scripts download regional extracts into `.cache/map-start-sources` and create `server/data/start-places.sqlite`. Neither the downloads nor the generated database belong in Git.

## Mobile builds

| Target | How to run |
| --- | --- |
| Android preview | From PowerShell run `.\mobile\android\build.ps1 -Channel Preview`. The separate `ru.vergin42.sport.preview` package opens the embedded demo and can coexist with the original app. |
| Android debug | Run `.\mobile\android\build.ps1 -Channel Debug`. Start the account server and use `adb reverse tcp:4187 tcp:4187` to reach it over USB. |
| iOS | Build the web app, then open `mobile/ios/Virgin42.xcodeproj` on macOS. Configure your signing team, identifier and HealthKit capability in Xcode before testing on a device. |

Android builds use JDK 21, Gradle 8.11.1, Android SDK 36 and Build Tools 36.0.0. The production Android identifier, URL paths and environment variable names retain their Virgin42 identifiers for compatibility. The source bundle contains no production signing keys.

## App icon

The approved Master International [MasterRunning vector](public/favicon.svg) is the source for all sizes. The web interface uses it directly. Keep the regular and winter icons in sync. Use the same contours for the Android adaptive foreground, the opaque iOS app icon and the watch icon. Android notifications use the shoe silhouette.

## Development

```sh
npm test
npm run build
```

The tests cover scoring, forecasts, privacy boundaries, imports, language switching and calendar handling. The build checks TypeScript and creates the web bundle in `dist`.

| Directory | Contents |
| --- | --- |
| [src](src) | React and TypeScript interface, charts, training calculations and local demo |
| [server](server) | Node.js API, database schema, rankings, provider connections and tests |
| [mobile](mobile) | Android, iOS and Garmin companion sources |
| [qa](qa) | Local browser checks with synthetic accounts |
| [public](public) | Icons, stickers, map resources and source attribution |
