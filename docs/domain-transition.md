# Moving MasterRunning to master-running.com

MasterRunning uses a single database while changing the public origin. The release requires separate DNS, HTTPS, server and client deployment steps. Keep the current production release available while preparing both hosts.

## Before activation

1. Verify a fresh restore in an isolated database. Compare the complete table list, row counts and content checksums with the source snapshot. Keep the live database, volumes, account IDs, signing configuration, sync encryption key and data directories unchanged. Do not import a snapshot over a live database.
2. Prepare HTTPS for the apex and www hosts. Route www to the apex. Keep vergin42.ru on valid HTTPS. Both application hosts must reach the same running API process during a handoff. Forward the exact original Host and reject unexpected hosts. Exclude query strings from logging, especially under `/api/auth/move/` and provider callbacks. Disable caching on these paths.
3. Keep the original COROS registration as `VIRGIN42_COROS_CLIENT_ID`. Register the callback `https://master-running.com/api/sync/coros/callback` separately and supply `VIRGIN42_COROS_PRIMARY_CLIENT_ID` for new authorizations. Keep the original client available for existing refresh tokens. Check registered callbacks and webhook destinations for every other enabled provider.
4. Check the certificate chain, account API, app links, map data, images and downloads on both hosts. Keep the application identifier and signing certificate unchanged. Do not offer a mobile update pointing to an unverified host.

## Transition

Set `VIRGIN42_PUBLIC_URL` to `https://master-running.com/` and `VIRGIN42_DOMAIN_MOVE_UNTIL` to an explicit future UTC timestamp in ISO 8601 format within the period of ownership of both hosts. Omitting the cutoff disables the handoff. Keep secrets and production configuration outside this repository.

- Old web links preserve their path, query and fragment. The old site checks the new HTTPS icon (192 × 192) without a referrer before redirecting. If the probe fails or times out, users can still work on the old site while DNS caches refresh. Legacy installed apps retain access to their existing API and update endpoints while the transition is enabled.
- Android build 36 retries an initial network failure against the original HTTPS service through December 19, 2026 (UTC). A new activity or a manual retry starts on the canonical host. It never ignores TLS errors or falls back for an API call.
- A same-browser handoff lasts at most 90 seconds. It requires an active old session and a fresh, secure, HTTP-only proof cookie on the target. No extra account or session is created. Signing out revokes the shared session. A different browser or an expired session requires regular sign-in.
- The browser can carry selected preferences, an invitation, the current runner's training drafts and a pending route. It uses a one-use encrypted fragment. The source stays untouched. Existing target values win. Storage restrictions, unavailable Web Crypto or a payload over 1 MB can prevent the local copy. Finish and save an active run before updating. Demo data, cached sticker packs and device permissions stay local to their origin.
- Test registration, login, logout, a private invitation, password reset, a saved route and a watch sync. Check an in-place update on a real phone. Re-enable browser notifications on the new origin when prompted. Compare database contents again, accounting for intervening user activity.

## Rollback and retirement

Keep the last verified release, Android update metadata and web assets. If checks fail, stop offering the new build and restore the previous application configuration and assets while keeping the live database. Keep both HTTPS endpoints functional for clients already updated. An Android downgrade may require a new build number.

Before releasing the old domain, finish moving callbacks, invites, mail and update traffic. Check for remaining installed clients, retire the handoff, and allow old sessions and cookies to expire while the domain is still controlled. Old bookmarks cannot redirect after ownership is lost.
