# Sharika staging recovery

The GitHub Actions workflow runs independently of the Cloudflare admin Worker. It backs up the configured staging application D1 database, Server Manager D1 database and staging R2 media. It verifies the downloaded archive before marking the snapshot complete. A restore reads Backblaze without calling Cloudflare. Store the encryption passphrase in an independent password manager as well as GitHub.

## Initial configuration

In GitHub, create the environment `sharika-staging-recovery`. Set variable `B2_BUCKET` to the private Backblaze bucket. Set secrets `B2_KEY_ID`, `B2_APPLICATION_KEY` (list, read and write scoped to that bucket), `RECOVERY_PASSPHRASE` (a new random high-entropy password), `CLOUDFLARE_API_TOKEN` for staging D1 export, and `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` for read access to staging media. Measure D1 export duration during quiet hours before enabling daily exports. Full snapshots accumulate, including media. Check available runner disk space, B2 storage budget and retention before scheduling. Protect recovery environment secrets and the checkout branch.

GitHub requires the workflow definition on the default branch to expose manual runs and execute the daily schedule. Its source and checkout target are on the integrated staging branch. Before enabling the schedule, configure keys, perform a backup and run a restore drill on a trusted Linux runner. For a standalone run, configure the same rclone remotes, install Wrangler, set CF_EXPORT_CONFIG to the absolute staging admin Wrangler config path and run the script with bash.

## Mobile recovery

From GitHub Actions, open **Sharika staging backup and recovery**. Use **backup** to create a snapshot and **restore-check** to decrypt it and verify database integrity on a temporary runner. The default snapshot selection is the newest completed upload.

To stage data on a new VPS, set environment variable `VPS_TARGET` to its recovery user and hostname. Store a dedicated SSH key in `VPS_SSH_KEY` and the server's independently verified host key in `VPS_KNOWN_HOSTS`. The Linux VPS needs an accessible SSH service and a writable home directory. Choose **restore-to-vps**. The job delivers verified SQLite databases, their SQL exports, and media under `~/sharika-recovery/<snapshot>/`.

## Service activation

This workflow restores staging files. Cutover still requires a portable API, Firebase configuration, voice/signaling and game dependencies, credentials provisioned independently of source control, media content types and application routing. D1 exports and R2 copies occur at different times. Active Durable Object sessions and transactions after export are outside the snapshot. Verify the ledger against an independent transaction record before opening wallet writes. Perform service, media, sign-in and two-client voice tests before routing users.

Run `bash ops/recovery/test.sh` to exercise archive encryption, retrieval, wallet fixture restore, re-run protection and rejection of a damaged archive using local storage.
