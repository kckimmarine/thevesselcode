# Market feed (BUNKER STEM + freight indices)

Production values are written to `public/data/market-feed.json` and mirrored to `data/market-feed.json` by `scripts/fetch-market-feed.mjs` (also run via `npm run pipeline:market` and the **Maritime ingestion cron** at 23:00 and 07:00 UTC, 08:00 and 16:00 KST).

## Data sources

| UI block | Source | Update cadence |
|----------|--------|----------------|
| **BUNKER STEM** (Singapore, Rotterdam, Houston) | [OilPriceAPI](https://www.oilpriceapi.com/) `GET /v1/prices/marine-fuels/latest` (`market_reporting`) | When provider publishes (typically daily per port/grade) |
| **BUNKER STEM** (Busan) | OilPriceAPI per-port codes (`VLSFO_KRPUS_USD`, etc.), or Yahoo Finance Brent and heating oil futures proxies | Per provider; actual Busan prices require an API key |
| **Freight & shipping indices** | OilPriceAPI `BALTIC_DRY_INDEX`, `BALTIC_CAPESIZE_INDEX` (and optional codes fetched one-by-one) | London business days for BDI/BCI |

The browser displays fetched prices, not randomized values. `EST.` identifies an indicative Busan price: the last cached price (or static baseline) is adjusted by the change in the corresponding futures benchmark. Its percentage is the futures daily change, **not** an observed Busan bunker change. Actual marine quotes show the change since the preceding cached observation; if an observation is missed this may cover more than one day. An unavailable comparison is shown as `—`. Hover over a quote for its source and observation dates.

The ticker date is the UTC fetch date, not necessarily the quote date. `meta.updatedAt` and the displayed date do not advance when no bunker quotes can be fetched. Individual quote timestamps can be older, especially on weekends or if a source fails. Failed sources retain cached quotes and report errors in the feed and logs; they are not replaced with random movements.

## Required secret

Add **`OILPRICE_API_KEY`** (or `OILPRICEAPI_KEY`) to:

- GitHub Actions → repository **Secrets** (used by `.github/workflows/maritime-ingestion-cron.yml`)
- Any manual/CI run of `npm run fetch-market-feed`

Without the key, bunker stems for three hubs update from the public marine-fuels endpoint. Busan uses explicitly marked futures-based estimates when possible, and **live Baltic indices** stay on the last cached JSON until a keyed fetch succeeds. Yahoo's public endpoint is not a guaranteed service; when it or the marine endpoint is unavailable the corresponding cached prices are retained.

## Local refresh

```bash
OILPRICE_API_KEY=your_token npm run fetch-market-feed
```
