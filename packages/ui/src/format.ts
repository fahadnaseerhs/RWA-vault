/** How Moonlight writes amounts, addresses and dates. Nothing here rounds. */

const UNIT = 10n ** 18n;

/**
 * An 18-decimal fine-gram amount, exact: "1,250.5 g". Trailing zeros are dropped, no digit
 * that the chain holds is.
 */
export function formatGrams(base: bigint): string {
  const sign = base < 0n ? "-" : "";
  const abs = base < 0n ? -base : base;
  const whole = (abs / UNIT).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = (abs % UNIT).toString().padStart(18, "0").replace(/0+$/, "");
  return `${sign}${whole}${frac ? `.${frac}` : ""} g`;
}

/** 0x1234…abcd. The full value is always one copy away. */
export function shorten(hex: string): string {
  return hex.length > 14 ? `${hex.slice(0, 6)}…${hex.slice(-4)}` : hex;
}

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** Unix seconds as "26 December 2026, 18:05 UTC", the same for every visitor. */
export function formatTime(seconds: bigint): string {
  const d = new Date(Number(seconds) * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** Seconds as "23 hours 53 minutes"; under a minute, in seconds. */
export function formatDuration(seconds: bigint): string {
  const say = (n: bigint, unit: string) => `${n} ${unit}${n === 1n ? "" : "s"}`;
  if (seconds < 60n) return say(seconds, "second");
  const hours = seconds / 3600n;
  const minutes = (seconds % 3600n) / 60n;
  return [hours && say(hours, "hour"), minutes && say(minutes, "minute")].filter(Boolean).join(" ");
}

/** The line every screen carries: which network, and that the custodian is simulated. */
export function networkLine(chainId?: number): string {
  const network =
    chainId === 31337
      ? "PRACTICE COPY, on this computer"
      : chainId === 421614
        ? "PUBLIC TEST NETWORK, Arbitrum Sepolia"
        : "Test network";
  return `${network}. Simulated custodian.`;
}

const EXPLORER: Record<number, string> = {
  421614: "https://sepolia.arbiscan.io",
};

/** Where the network's explorer shows an address or a transaction; the practice chain has none. */
export function explorerUrl(
  chainId: number,
  kind: "address" | "tx",
  value: string,
): string | undefined {
  const base = EXPLORER[chainId];
  return base && `${base}/${kind}/${value}`;
}
