# Telegram Notifications for New ikman.lk Ads

This project checks Ikman house-rental listings against the filters in
[`urls.ts`](./urls.ts) and sends a Telegram notifications when it finds a new listing.
The GitHub Actions workflow checks once per run; configure cron-job.org to
dispatch it every 10 minutes.

## What it does

- Fetches and parses the filtered Ikman listings.
- Compares listing URLs with `old-ads.json` to identify new ads.
- Sends each new listing's title and link to Telegram.
- Saves successfully notified listings so they are not reported again.
- On the first run, records the current listings without sending notifications.

The current URL filters for house rentals, selected locations,
listings with 2, 3, 4, 6, or 7 bedrooms, prices from LKR 55,000 to 110,000,
and 1–4 bathrooms. Edit `IKMAN_RENTALS_URL` in `urls.ts` to change the search
and filters.

## Setup

1. Create a Telegram bot with [@BotFather](https://t.me/BotFather) and copy its
   bot token.
2. Start a conversation with the bot (or add it to the target group), then get
   the chat ID for that conversation.
3. In the GitHub repository, open **Settings → Secrets and variables →
   Actions → New repository secret**. Add:
   - `BOT_TOKEN`: the token from BotFather.
   - `CHAT_ID`: the destination chat ID.
4. Update `IKMAN_RENTALS_URL` in `urls.ts` with the Ikman search URL you want to
   monitor, then commit and push the changes.

Do not commit bot tokens or other credentials. For local use, put them in a
`.env` file in the project root (it is ignored by Git):

```dotenv
BOT_TOKEN=your-telegram-bot-token
CHAT_ID=your-telegram-chat-id
```

## Run locally

Requires Node.js 22 or later.

```sh
npm ci
npm start
```

`npm start` keeps checking every five minutes. To run just one check:

```sh
npm run run:once
```

## Run on GitHub Actions every 10 minutes

The workflow at `.github/workflows/rental-bot.yml` is manually triggerable and
checks once per run. It also commits changes to `old-ads.json`, which preserves
the seen-listing history between runs. To run it on a 10-minute cadence:

1. Create a GitHub token that can dispatch Actions workflows for this
   repository. For a fine-grained personal access token, grant **Actions:
   Read and write** access to the repository.
2. In [cron-job.org](https://console.cron-job.org/), create a job with a
   10-minute interval:
   - **Request URL:** `https://api.github.com/repos/OWNER/REPOSITORY/actions/workflows/rental-bot.yml/dispatches`
     (replace `OWNER/REPOSITORY` with the GitHub repository path).
   - **Method:** `POST`
   - **Headers:**
     - `Authorization: Bearer YOUR_GITHUB_TOKEN`
     - `Accept: application/vnd.github+json`
     - `X-GitHub-Api-Version: 2022-11-28`
     - `Content-Type: application/json`
   - **Request body:** `{"ref":"main"}` (replace `main` if the default branch
     has a different name).
3. Run the workflow once from the repository's **Actions** tab to confirm that
   the secrets and cron configuration work.

Keep the GitHub token private and store it securely in cron-job.org. The
workflow serializes runs to avoid overlapping checks.

## Development

```sh
npm run check
```
