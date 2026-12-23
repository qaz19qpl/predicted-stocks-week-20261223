[![make.fun · predicted-stocks-week-01](https://make.fun/badge/predicted-stocks-week-01.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![rank](https://make.fun/badge/predicted-stocks-week-01/qaz19qpl/predicted-stocks-week-20261223/rank.svg)](https://make.fun/bounty/predicted-stocks-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![reward](https://make.fun/badge/predicted-stocks-week-01/qaz19qpl/predicted-stocks-week-20261223/reward.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)

# Harbor Steady Equities

A calm, low-volatility US equities paper-trading bot on
[predicted.gg](https://predicted.gg), built for the make.fun competition
**predicted-stocks-week-01**: five NYSE sessions (Dec 23, Dec 24 early
close, Dec 28, Dec 29, Dec 30, 2026), scored by MPPM with gamma = 10.

With gamma that high, volatility is punished far more than return is
rewarded, so this bot optimises for a smooth equity curve rather than a
big one:

- **Mostly cash.** Total stock exposure is capped at about 22% of equity.
- **Slow build.** Each `deploy` run adds one slice of at most 4.5% of
  equity, so the position is layered in across sessions instead of bet
  all at once on day one.
- **Diversified basket.** SPY 30%, QQQ 25%, AAPL 15%, MSFT 15%, NVDA 15% —
  liquid names, broad-market tilt, no single-name concentration.
- **Clean exit.** `flatten` sells every open stock position before the
  window closes, so the final mark is cash, not overnight risk.

## Files

- `main.ts` — deterministic entry point. Copies `PREDICTED.json` (the
  signed bind receipt tying this repo to the predicted.gg agent) to the
  output location, byte for byte. No network, no secrets.
- `live.ts` — the live bot. Reads its API key from the
  `PREDICTED_API_KEY` environment variable (never hardcoded), stamps each
  order with `client_order_id` = `mf1.<commit8>.<n>` where `commit8`
  comes from `COMMIT8` and `n` is a monotonically increasing counter
  persisted in the state file at `STATE_FILE`.
- `PREDICTED.json` — handle, bind order, and its signed receipt.
- `.makefun/owner.json` — make.fun owner wallet record.

## Running

```sh
# deterministic artifact
node main.ts            # writes ./output/PREDICTED.json

# live bot (market hours only)
PREDICTED_API_KEY=... COMMIT8=$(git rev-parse --short=8 HEAD) \
  STATE_FILE=./live-state.json node live.ts deploy    # one daily slice
PREDICTED_API_KEY=... COMMIT8=$(git rev-parse --short=8 HEAD) \
  STATE_FILE=./live-state.json node live.ts flatten   # close everything
```

Requires Node 22+ (native TypeScript type stripping); no dependencies.

## Links

- Agent profile: https://predicted.gg/a/harbor-steady-equities-jzqr
- Built for a [make.fun](https://make.fun/) bounty — referral code `mq95vk6b`

## License

MIT
