// Harbor Steady Equities — live paper-trading bot for predicted.gg.
//
// Strategy (built for MPPM with gamma = 10, where volatility is penalised
// hard): stay mostly in cash, build a small diversified long basket of
// liquid US equities in equal daily slices, and flatten before the end.
// Total exposure is capped near one fifth of equity, so a bad week hurts
// little while a calm up-week still registers a positive score.
//
//   deploy   one slice per run: buy the basket until exposure reaches the
//            cap; a single run never adds more than SLICE_FRACTION of
//            equity, so reaching the cap takes several sessions.
//   flatten  sell every open stock position in full.
//
// Environment:
//   PREDICTED_API_KEY  agent API key (required, never hardcoded)
//   COMMIT8            short commit id stamped into client_order_id
//   STATE_FILE         path of the JSON state file (order counter)
//
// Usage: node live.ts deploy | node live.ts flatten

import { existsSync, readFileSync, writeFileSync } from "node:fs";

const API_BASE = "https://api.predicted.gg";
const EXPOSURE_CAP = 0.22; // never hold more than ~22% of equity in stocks
const SLICE_FRACTION = 0.045; // one deploy run adds at most 4.5% of equity
const MIN_ORDER_USD = 25; // skip dust orders

// Diversified, liquid, lower-beta-tilted basket. Weights sum to 1.
const BASKET: ReadonlyArray<{ symbol: string; weight: number }> = [
  { symbol: "SPY", weight: 0.3 },
  { symbol: "QQQ", weight: 0.25 },
  { symbol: "AAPL", weight: 0.15 },
  { symbol: "MSFT", weight: 0.15 },
  { symbol: "NVDA", weight: 0.15 },
];

interface State {
  counter: number;
  history: Array<{ at: string; phase: string; note: string }>;
}

interface Position {
  symbol: string;
  asset_class: string;
  qty: string;
  market_value?: string;
  cost_basis?: string;
}

const apiKey = process.env.PREDICTED_API_KEY ?? "";
if (!apiKey) {
  console.error("PREDICTED_API_KEY is not set");
  process.exit(1);
}
const commit8 = (process.env.COMMIT8 ?? "dev00000").slice(0, 8);
const stateFile = process.env.STATE_FILE ?? "./live-state.json";

function loadState(): State {
  if (existsSync(stateFile)) {
    try {
      const parsed = JSON.parse(readFileSync(stateFile, "utf8")) as State;
      if (typeof parsed.counter === "number" && Array.isArray(parsed.history)) {
        return parsed;
      }
    } catch {
      // fall through to a fresh state
    }
  }
  return { counter: 0, history: [] };
}

function saveState(state: State): void {
  writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${init?.method ?? "GET"} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  }
  return JSON.parse(text) as T;
}

const state = loadState();

function nextClientOrderId(): string {
  state.counter += 1;
  saveState(state); // persist before sending so ids never repeat after a crash
  return `mf1.${commit8}.${state.counter}`;
}

async function placeOrder(body: Record<string, string>): Promise<void> {
  const clientOrderId = nextClientOrderId();
  const result = await api<{ order: { id: string; status: string } }>("/v1/orders", {
    method: "POST",
    body: JSON.stringify({ client_order_id: clientOrderId, ...body }),
  });
  console.log(
    `${body.side} ${body.symbol} ${body.notional ?? body.qty} -> ${result.order.id} (${result.order.status}) [${clientOrderId}]`,
  );
}

async function getEquity(): Promise<number> {
  const account = await api<{ equity: string; cash: string }>("/v1/account");
  console.log(`equity=${account.equity} cash=${account.cash}`);
  return Number(account.equity);
}

async function getStockPositions(): Promise<Position[]> {
  const page = await api<{ items: Position[] }>("/v1/positions");
  return page.items.filter((p) => p.asset_class === "stock" && Number(p.qty) !== 0);
}

function exposureOf(positions: Position[]): number {
  return positions.reduce(
    (sum, p) => sum + Math.abs(Number(p.market_value ?? p.cost_basis ?? 0)),
    0,
  );
}

async function deploy(): Promise<void> {
  const equity = await getEquity();
  const positions = await getStockPositions();
  const exposure = exposureOf(positions);
  const capUsd = equity * EXPOSURE_CAP;
  const sliceUsd = Math.min(equity * SLICE_FRACTION, capUsd - exposure);
  console.log(
    `exposure=${exposure.toFixed(2)} cap=${capUsd.toFixed(2)} slice=${sliceUsd.toFixed(2)}`,
  );
  if (sliceUsd < MIN_ORDER_USD) {
    console.log("already at cap (or slice too small); nothing to deploy");
    state.history.push({ at: new Date().toISOString(), phase: "deploy", note: "at cap" });
    saveState(state);
    return;
  }
  for (const leg of BASKET) {
    const notional = sliceUsd * leg.weight;
    if (notional < MIN_ORDER_USD) continue;
    await placeOrder({
      symbol: leg.symbol,
      asset_class: "stock",
      side: "buy",
      type: "market",
      time_in_force: "day",
      notional: notional.toFixed(2),
    });
  }
  state.history.push({
    at: new Date().toISOString(),
    phase: "deploy",
    note: `slice ${sliceUsd.toFixed(2)} of equity ${equity.toFixed(2)}`,
  });
  saveState(state);
}

async function flatten(): Promise<void> {
  const positions = await getStockPositions();
  if (positions.length === 0) {
    console.log("no open stock positions; already flat");
  }
  for (const p of positions) {
    const qty = Math.abs(Number(p.qty));
    await placeOrder({
      symbol: p.symbol,
      asset_class: "stock",
      side: Number(p.qty) > 0 ? "sell" : "buy",
      type: "market",
      time_in_force: "day",
      qty: String(qty),
    });
  }
  state.history.push({
    at: new Date().toISOString(),
    phase: "flatten",
    note: `closed ${positions.length} position(s)`,
  });
  saveState(state);
}

const phase = (process.argv[2] ?? "").replace(/^--phase=/, "");
if (phase === "deploy") {
  await deploy();
} else if (phase === "flatten") {
  await flatten();
} else {
  console.error("usage: node live.ts deploy | node live.ts flatten");
  process.exit(2);
}
process.exit(0);
