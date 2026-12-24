/**
 * Pure description of what a transaction moves, read from algosdk v3's nested fields
 * (`payment`, `assetTransfer`, `applicationCall`) and never from flat v2 names such as `amount`
 * or `reKeyTo` (AW-2026-112). Structural types only, so it runs in the Node unit tests.
 */

interface AddressLike {
  toString(): string;
}

interface ResourceRefLike {
  appIndex?: bigint | number;
  assetIndex?: bigint | number;
  address?: AddressLike;
  holding?: { assetIndex: bigint | number; address?: AddressLike };
  locals?: { appIndex: bigint | number; address?: AddressLike };
  box?: { appIndex: bigint | number; name: Uint8Array };
}

export interface ReviewTxnLike {
  type?: string;
  payment?: { receiver?: AddressLike; amount?: bigint | number };
  assetTransfer?: {
    assetIndex?: bigint | number;
    receiver?: AddressLike;
    amount?: bigint | number;
    assetSender?: AddressLike;
  };
  applicationCall?: {
    appIndex?: bigint | number;
    onComplete?: number;
    access?: ReadonlyArray<ResourceRefLike>;
    rejectVersion?: number;
    appArgs?: ReadonlyArray<Uint8Array>;
    accounts?: ReadonlyArray<AddressLike>;
    foreignAssets?: ReadonlyArray<bigint | number>;
    foreignApps?: ReadonlyArray<bigint | number>;
    boxes?: ReadonlyArray<{ appIndex: bigint | number; name: Uint8Array }>;
  };
}

export interface TransferDetails {
  /** `undefined` for the native token, the asset id for an asset transfer. */
  assetId?: string;
  /** Base units, exactly as signed. */
  amount: bigint;
  receiver?: string;
  /** Clawback source: the asset is taken from this account, not from the sender. */
  assetSender?: string;
}

const isZero = (value?: bigint | number): boolean => value === undefined || BigInt(value) === 0n;

/** What a `pay` / `axfer` transaction moves; undefined for every other type. */
export function describeTransfer(txn?: ReviewTxnLike | null): TransferDetails | undefined {
  if (!txn) return undefined;
  if (txn.type === "pay" && txn.payment) {
    return {
      amount: BigInt(txn.payment.amount ?? 0),
      receiver: txn.payment.receiver?.toString(),
    };
  }
  if (txn.type === "axfer" && txn.assetTransfer) {
    const transfer = txn.assetTransfer;
    return {
      assetId: BigInt(transfer.assetIndex ?? 0).toString(),
      amount: BigInt(transfer.amount ?? 0),
      receiver: transfer.receiver?.toString(),
      assetSender: transfer.assetSender?.toString() || undefined,
    };
  }
  return undefined;
}

const ZERO_ADDRESS = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ";
/** The zero address in an access-list entry stands for the transaction's sender. */
const accessAddress = (address?: AddressLike): string => {
  const text = address?.toString();
  return !text || text === ZERO_ADDRESS ? "sender" : text;
};

/**
 * One line per entry of an application call's access list (ARC-4 resource references), so the
 * accounts, assets, holdings, local states and boxes it makes available are all visible
 * (AW-2026-122).
 */
export function describeAccessList(txn?: ReviewTxnLike | null): string[] {
  const access = txn?.applicationCall?.access ?? [];
  return access.map((ref) => {
    if (ref.holding) {
      return `holding: asset ${BigInt(ref.holding.assetIndex)} of ${accessAddress(ref.holding.address)}`;
    }
    if (ref.locals) {
      return `local state: app ${BigInt(ref.locals.appIndex)} of ${accessAddress(ref.locals.address)}`;
    }
    if (ref.box) {
      const name = Array.from(ref.box.name, (b) => b.toString(16).padStart(2, "0")).join("");
      return `box: app ${BigInt(ref.box.appIndex)}, name 0x${name}`;
    }
    if (ref.address) return `account: ${ref.address.toString()}`;
    if (!isZero(ref.appIndex)) return `app: ${BigInt(ref.appIndex!)}`;
    if (!isZero(ref.assetIndex)) return `asset: ${BigInt(ref.assetIndex!)}`;
    return "empty reference";
  });
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export interface AppArgument {
  hex: string;
  /** Set when every byte is printable ASCII. */
  text?: string;
  /** The value of an 8 or 32 byte big-endian number (ABI uint64 / uint256). */
  uint?: string;
  /** A 32 byte value read as an address (ABI address), e.g. the recipient of a token transfer. */
  address?: string;
}

export interface AppContents {
  args: AppArgument[];
  accounts: string[];
  assets: string[];
  apps: string[];
  boxes: Array<{ app: string; name: string }>;
}

/**
 * The raw contents of an application call (AW-2026-125). The type of an argument is not part of
 * the transaction, so every reading that fits is given: a 32 byte value is both an address and a
 * number. Small numbers are never offered as addresses.
 */
export function describeAppContents(
  txn: ReviewTxnLike | null | undefined,
  encodeAddress: (publicKey: Uint8Array) => string,
): AppContents {
  const call = txn?.applicationCall;
  return {
    args: (call?.appArgs ?? []).map((arg) => {
      const hex = toHex(arg);
      const result: AppArgument = { hex };
      if (arg.length > 0 && arg.every((b) => b >= 0x20 && b <= 0x7e)) {
        result.text = String.fromCharCode(...arg);
      }
      if (arg.length === 8 || arg.length === 32) result.uint = BigInt(`0x${hex}`).toString();
      // A uint256 amount has leading zeros; a public key practically never has eight of them.
      if (arg.length === 32 && arg.slice(0, 8).some((b) => b !== 0)) {
        result.address = encodeAddress(arg);
      }
      return result;
    }),
    accounts: (call?.accounts ?? []).map((account) => account.toString()),
    assets: (call?.foreignAssets ?? []).map((id) => BigInt(id).toString()),
    apps: (call?.foreignApps ?? []).map((id) => BigInt(id).toString()),
    boxes: (call?.boxes ?? []).map((box) => ({
      app: BigInt(box.appIndex).toString(),
      name: toHex(box.name),
    })),
  };
}

/** The id (base64) of the atomic group the transaction belongs to, if any. */
export function describeGroup(txn?: { group?: Uint8Array } | null): string | undefined {
  const group = txn?.group;
  return group && group.length > 0 ? btoa(String.fromCharCode(...group)) : undefined;
}

/** The version an application call is rejected below (0 / absent = no restriction). */
export function describeRejectVersion(txn?: ReviewTxnLike | null): number | undefined {
  const version = txn?.applicationCall?.rejectVersion;
  return version && version > 0 ? version : undefined;
}

/**
 * How to label an asset amount. Without known metadata the amount is shown in raw base units
 * under the asset id taken from the transaction itself - never as the native token and never
 * scaled by guessed decimals (AW-2026-117).
 */
export function assetAmountLabel(
  assetId: string,
  amount: bigint,
  meta?: { name?: string; decimals?: number },
): { text: string; known: boolean } {
  if (!meta || meta.decimals === undefined) {
    return { text: `${amount.toString()} (asset ${assetId}, base units)`, known: false };
  }
  const decimals = Math.max(0, Math.floor(meta.decimals));
  const base = 10n ** BigInt(decimals);
  const whole = amount / base;
  const fraction = decimals === 0 ? "" : "." + (amount % base).toString().padStart(decimals, "0");
  const unit = meta.name ? ` ${meta.name}` : "";
  return { text: `${whole.toString()}${fraction}${unit} (asset ${assetId})`, known: true };
}
