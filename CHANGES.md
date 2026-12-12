# What changed

## Crop advisor (replaces "AI insights")
- New `GET /advisor/plan`: ranks crops in milliseconds with rules, no AI call. Uses the 7-day ML forecast, 10-year Kisii averages for the coming months, and the farmer's plantings.
- Gives: crops to plant now, fast crops (75 days or less), companions beside current crops (by planting date), best crops per month for 6 months, and what to grow after each harvest.
- New `GET /advisor/notes`: one short Gemini call for tips. Prompt is about 600 characters of compact text, answer is capped at 420 tokens, thinking is set to minimal, result cached 6 hours. The page shows the plan first and the tips fill in after.
- Old `/chat/insights` is left in place but no longer used.

## Plantings (planting dates)
- New `/plantings` endpoints and `plantings` collection. Existing `users.crops` are converted automatically. `users.crops` stays in sync.
- `GET /crops/catalog` for the crop picker.

## Faster and smaller AI traffic
- Chat context uses short keys, rounded numbers, last 6 turns, 150-word answers.
- Gemini calls use `generation_config` (max tokens, thinking level) with an automatic retry without it if the model rejects it.
- JSON responses are gzip-compressed.

## Fixes found while reading the backend
- Forecast started at "last day in the dataset + 1" (25 Oct 2025). It now starts today (Kenya time) and refreshes daily.
- The forecast took about 45 seconds to build and blocked startup. It now builds in the background and is saved in MongoDB, so restarts are instant.
- One odd `/forecast/range` request used to overwrite the shared forecast cache. It no longer does.
- Added `CORS_ORIGIN_REGEX` for Cloudflare preview URLs, `render.yaml`, and a corrected `requirements.txt`.
