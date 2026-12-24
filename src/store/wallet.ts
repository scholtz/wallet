import type { ActionContext, ActionTree, MutationTree, Store } from "vuex";
import algosdk, {
  type Account as AlgorandAccount,
  type MultisigMetadata,
} from "algosdk";
import CryptoJS from "crypto-js";
import cryptoRandomString from "crypto-random-string";
import db from "../shared/db";
import {
  clearHadWalletMarker,
  requestPersistentStorage,
  setHadWalletMarker,
} from "@/scripts/storagePersistence";
import wc from "../shared/wc";
import { safeJsonParse, safeJsonStringify } from "@walletconnect/safe-json";
import { mergeSharedWcItems } from "@/scripts/walletSharedItems";
import {
  MIN_PASSWORD_LENGTH,
  accountDeletionBlocker,
  accountHoldsSecret,
  isWatchOnlyAccount,
  mergePrivateAccounts,
  removeAccountByAddr,
  restoreKeyBytes,
  serializePersistedWallet,
  toKeyBytes,
  type PersistableWallet,
  validateNewPassword,
  validateWalletBlob,
} from "@/scripts/walletPersist";
import {
  assertSameWalletSession,
  currentWalletSession,
  nextWalletSession,
} from "@/scripts/walletSession";
import type { RootState } from "./index";
import {
  generateHdMnemonic,
  hdDeriveAddress,
  isValidHdMnemonic,
} from "../scripts/encoding/hdWallet";
import {
  clearDerivedKeys,
  decryptWalletData,
  encryptWalletData,
  isLegacyEncryptedData,
} from "../scripts/encoding/walletCrypto";
import {
  falconAddressFromPublicKey,
  falconKeyPairFromMnemonic,
  generateFalconMnemonic,
  isValidFalconMnemonic,
} from "../scripts/encoding/falcon";

type WalletAccountData = Record<string, IAccountData>;

type AmountLike = number | bigint;

/**
 * Remember the wallet this browser uses (so a later, vanished wallet can be reported as such) and
 * ask the browser not to evict the wallet database.
 */
function markWalletUsed(name: string) {
  localStorage.setItem("lastUsedWallet", name);
  setHadWalletMarker();
  void requestPersistentStorage();
}

export interface AccountAssetHolding {
  assetId: bigint;
  amount: AmountLike;
  creator?: string;
  deleted?: boolean;
  isFrozen?: boolean;
  optedInAtRound?: bigint;
  optedOutAtRound?: bigint;
}

export interface IAccountData {
  address?: string;
  addr?: string;
  amount?: AmountLike;
  "amount-without-pending-rewards"?: AmountLike;
  "apps-local-state"?: unknown[];
  "apps-total-schema"?: Record<string, unknown>;
  assets?: AccountAssetHolding[];
  arc200?: Record<string, Arc200Info>;
  "auth-addr"?: string;
  "created-apps"?: unknown[];
  "created-assets"?: unknown[];
  "created-at-round"?: number;
  deleted?: boolean;
  participation?: Record<string, unknown>;
  "pending-rewards"?: AmountLike;
  "reward-base"?: AmountLike;
  rekeyedTo?: string;
  rewards?: AmountLike;
  round?: number;
  "sig-type"?: string;
  status?: string;
  "total-apps-opted-in"?: number;
  "total-assets-opted-in"?: number;
  "total-box-bytes"?: number;
  "total-boxes"?: number;
  "total-created-apps"?: number;
  "total-created-assets"?: number;
}

export interface WalletAccount {
  addr: string;
  address?: string;
  name?: string;
  params?: algosdk.MultisigMetadata;
  data?: WalletAccountData;
  type?:
    | "2faApi"
    | "2fa"
    | "msig"
    | "ledger"
    | "wc"
    | "emailPwd"
    | "hd"
    | "falcon1024";
  recoveryAccount?: string;
  /** ARC-52 (BIP32-Ed25519) master mnemonic. Only set on the root (iteration 0) hd account. */
  hdMnemonic?: string;
  /** Address of the hd account holding hdMnemonic. Set on every hd account, including the root. */
  hdRootAddr?: string;
  /** Hardened BIP44 account' path component ("iteration"). */
  hdAccountIndex?: number;
  /** Whether the user has confirmed backing up this account's recovery secret (mnemonic). Only meaningful for accounts holding their own secret, e.g. an hd root account. */
  backedUp?: boolean;
  /** Network this account entry was created under (e.g. "mainnet-v1.0"). */
  network?: string;
  /** Present on plain ed25519 / ARC-76 (emailPwd) accounts that store their own secret key. */
  sk?: Uint8Array;
  /** Falcon-1024 (post-quantum) accounts: the 25-word Algorand mnemonic the key pair is derived from. Same trust model as sk — the whole wallet blob is encrypted before persisting. */
  falconMnemonic?: string;
  /** Falcon-1024 accounts: the Falcon-1024 public key (~1793 bytes). */
  falconPublicKey?: Uint8Array;
  /** Falcon-1024 accounts: the Falcon-1024 private key (~2305 bytes). Deterministically re-derivable from falconMnemonic; stored so signing doesn't pay WASM keygen each time. */
  falconPrivateKey?: Uint8Array;
  /** Top-level rekey target, set/cleared by setPrivateAccount when the account's own data no longer matches its per-network rekeyedTo. */
  rekeyedTo?: string;
  /** ARC-76 (emailPwd) accounts: whether the derived secret key was persisted alongside the account. */
  savePassword?: boolean;
  /** ARC-76 (emailPwd) accounts: the email used to derive the account. */
  email?: string;
  /** Hides the account from the main accounts list (e.g. the underlying multisig account of a 2FA-API account). */
  isHidden?: boolean;
  /** 2FA / 2FA-API accounts: the address of the account being protected. */
  primaryAccount?: string;
  /** 2FA accounts: the address of the second signer in the underlying multisig. */
  twoFactorAccount?: string;
  /** 2FA-API accounts: the address of the underlying (hidden) multisig account. */
  multisigAccount?: string;
  /** 2FA-API accounts: identifier of the external 2FA provider used to authorize the second signature. */
  twoFactorAuthProvider?: string;
  /** Ledger accounts: the address at BIP44 index 0 on the connected device, used to re-identify the device. */
  addr0?: string;
  /** Ledger accounts: BIP44 address index on the connected device. */
  slot?: number;
  /**
   * WalletConnect ("wc") accounts: the WC session object. Kept as `unknown`
   * here rather than importing WalletConnect's session type - WC-specific
   * store/session typing (src/store/wc.ts, src/store/wcClient.ts) is owned
   * by a separate, concurrent change and out of scope for this file.
   */
  session?: unknown;
  /** WalletConnect ("wc") accounts: protocol version used to establish the session. */
  ver?: "1" | "2";
}

export interface WalletState {
  name: string;
  isOpen: boolean;
  time: number | Date;
  pass: string;
  privateAccounts: WalletAccount[];
  algodHost: string[];
  lastPayTo: string;
  lastActiveAccount: string;
  lastActiveAccountName: string;
  transaction: algosdk.indexerModels.Transaction | undefined;
  wc: Record<string, string>;
}

type Arc200Info = {
  arc200id: string;
  balance: bigint;
  name: string;
  decimals: number;
  symbol: string;
};

type AddPrivateAccountPayload = {
  name: string;
  secret: AlgorandAccount & { name?: string };
  network: string;
};

type AddArc200AssetPayload = {
  addr: string;
  arc200Info: Arc200Info;
  network: string;
};

type UpdateArc200BalancePayload = {
  addr: string;
  network: string;
  arc200Id: string;
  balance: bigint | number | string;
};

type PublicAccountPayload = {
  name: string;
  addr: string;
};

type DeleteAccountPayload = PublicAccountPayload & {
  /** The wallet password: required to delete an account that holds its own key material. */
  pass?: string;
};

type AccountInfoUpdate = Partial<WalletAccount> & Partial<IAccountData>;

type SetPrivateAccountPayload = {
  info: AccountInfoUpdate;
  network: string;
};

type SetAccountRekeyPayload = {
  addr: string;
  network: string;
  rekeyedTo?: string;
};

type AddEmailPasswordAccountPayload = {
  name: string;
  savePassword: boolean;
  email: string;
  genAccount: AlgorandAccount;
  network: string;
};

type AddMultiAccountPayload = {
  addr: string;
  params: MultisigMetadata;
  name: string;
  network: string;
};

type Add2FAAccountPayload = {
  params: MultisigMetadata;
  addr: string;
  name: string;
  primaryAccount: string;
  recoveryAccount: string;
  twoFactorAccount: string;
  network: string;
};

type Add2FAApiAccountPayload = {
  addr: string;
  name: string;
  primaryAccount: string;
  recoveryAccount: string;
  multisigAccount: string;
  network: string;
  twoFactorAuthProvider: string;
};

type AddLedgerAccountPayload = {
  name: string;
  addr: string;
  addr0: string;
  slot: number;
  network: string;
};

type AddWalletConnectAccountPayload = {
  name: string;
  addr: string;
  session: unknown;
  network: string;
};

type AddHdWalletAccountMutationPayload = {
  name: string;
  addr: string;
  mnemonic: string;
  hdAccountIndex: number;
  network: string;
  backedUp: boolean;
};

type AddHdWalletChildAccountMutationPayload = {
  name: string;
  addr: string;
  hdRootAddr: string;
  hdAccountIndex: number;
  network: string;
};

type AddFalconAccountMutationPayload = {
  name: string;
  addr: string;
  mnemonic: string;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
  network: string;
  backedUp: boolean;
};

type SetIsOpenPayload = {
  name: string;
  pass: string;
};

type WalletConnectStorage = Record<string, string>;

const state = (): WalletState => ({
  name: "w2",
  isOpen: false,
  time: 2000000000000,
  pass: "U2FsdGVkX1/P98d6R7QllvTWEyp77oEiZ1kkr6NOcNQ=",
  privateAccounts: [],
  algodHost: [],
  lastPayTo: "",
  lastActiveAccount: "",
  lastActiveAccountName: "",
  transaction: undefined,
  wc: {},
});

const ACCOUNT_DATA_KEYS = [
  "address",
  "addr",
  "amount",
  "amount-without-pending-rewards",
  "apps-local-state",
  "apps-total-schema",
  "arc200",
  "assets",
  "auth-addr",
  "created-apps",
  "created-assets",
  "created-at-round",
  "deleted",
  "participation",
  "pending-rewards",
  "reward-base",
  "rekeyedTo",
  "rewards",
  "round",
  "sig-type",
  "status",
  "total-apps-opted-in",
  "total-assets-opted-in",
  "total-box-bytes",
  "total-boxes",
  "total-created-apps",
  "total-created-assets",
] as const;

type AccountDataKey = (typeof ACCOUNT_DATA_KEYS)[number];

const ACCOUNT_DATA_KEY_SET = new Set<AccountDataKey>(ACCOUNT_DATA_KEYS);

const isAccountDataKey = (value: PropertyKey): value is AccountDataKey =>
  ACCOUNT_DATA_KEY_SET.has(value as AccountDataKey);
const ensureAccountNetworkData = (
  account: WalletAccount,
  network: string
): IAccountData => {
  if (!account.data) {
    account.data = {};
  }
  if (!account.data[network]) {
    account.data[network] = { amount: BigInt(0) };
  }
  return account.data[network];
};
const parseEntry = (entry: [string, unknown]) => {
  const serialized = typeof entry[1] === "string" ? entry[1] : "";
  return [entry[0], safeJsonParse(serialized)];
};
const toErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
};
/**
 * Thrown when the persisted wallet record cannot be decrypted with this tab's password, i.e.
 * another tab changed the password or replaced the record. Writing anyway would re-encrypt the
 * wallet with a stale password (AW-2026-060), so the save is refused.
 */
class PersistedWalletUnreadableError extends Error {
  constructor() {
    super("The stored wallet could not be read with this tab's password.");
    this.name = "PersistedWalletUnreadableError";
  }
}

/**
 * Addresses this tab has already seen in the persisted record (loaded or saved). An account
 * that is persisted but not in this set was added by another tab and must survive this tab's
 * save (AW-2026-059).
 */
let knownAddresses = new Set<string>();
const rememberAddresses = (addresses: string[]) => {
  knownAddresses = new Set(addresses);
};

/** Watch-only accounts whose deletion is being saved: see `mergePrivateAccounts`. */
const deletedWatchOnly = new Set<string>();

/** Ends the session; run together with the `logout` commit, with no await in between. */
const endWalletSession = () => {
  nextWalletSession();
  knownAddresses = new Set();
};

/** Toasts and returns true when `pass` is not acceptable as a new wallet password (AW-2026-066). */
const rejectWeakPassword = (
  dispatch: (type: string, payload: string, options: { root: true }) => unknown,
  pass: string
): boolean => {
  const problem = validateNewPassword(pass);
  if (!problem) return false;
  dispatch(
    "toast/openError",
    problem === "empty"
      ? "Password must not be empty"
      : `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    { root: true }
  );
  return true;
};

/** The accounts and settings a save writes, and the addresses this tab knew to be stored. */
interface SaveSource {
  wallet: PersistableWallet<WalletAccount>;
  known: ReadonlySet<string>;
}

interface MergedWallet {
  data: string;
  privateAccounts: WalletAccount[];
  added: WalletAccount[];
  removed: string[];
  /** Watch-only accounts of this tab whose key another tab imported (AW-2026-130). */
  upgraded: WalletAccount[];
  /** Addresses of the merged list at serialize time (a snapshot, not the live array). */
  addresses: string[];
}

/**
 * Serialize the wallet for persisting, taking the persisted value of the shared wc items and the
 * accounts other tabs added (decrypted with `persistedPass`) instead of only this tab's
 * possibly stale in-memory copy. Throws PersistedWalletUnreadableError if the record cannot be
 * read - never falls back to overwriting it.
 */
const serializeWalletMergingSharedItems = async (
  source: () => SaveSource,
  persistedData: string,
  persistedPass: string
): Promise<MergedWallet> => {
  let persisted: {
    wc?: Record<string, string>;
    privateAccounts?: WalletAccount[];
  };
  try {
    persisted = JSON.parse(await decryptWalletData(persistedData, persistedPass));
  } catch (error) {
    console.error("Could not read the stored wallet before saving", error);
    throw new PersistedWalletUnreadableError();
  }
  // Read only now: accounts created while decrypting are included, and a wallet closed meanwhile
  // is taken from its snapshot instead of the emptied store.
  const { wallet, known } = source();
  const wc = mergeSharedWcItems(wallet.wc, persisted.wc);
  if (Array.isArray(persisted.privateAccounts)) {
    for (const account of persisted.privateAccounts) {
      if (account && typeof account === "object") restoreKeyBytes(account);
    }
  }
  const before = new Map(wallet.privateAccounts.map((a) => [a.addr, a] as const));
  const privateAccounts = mergePrivateAccounts(
    wallet.privateAccounts,
    persisted.privateAccounts,
    known,
    deletedWatchOnly
  );
  return {
    data: serializePersistedWallet(wallet, { wc, privateAccounts }),
    privateAccounts,
    addresses: privateAccounts.map((a) => a.addr),
    // What the merge changed relative to this tab: applied to the live state after the awaits,
    // so accounts created meanwhile are not overwritten.
    added: privateAccounts.filter((a) => !before.has(a.addr)),
    upgraded: privateAccounts.filter((a) => {
      const own = before.get(a.addr);
      return !!own && isWatchOnlyAccount(own) && !isWatchOnlyAccount(a);
    }),
    removed: [...before.keys()].filter(
      (addr) => !privateAccounts.some((a) => a.addr === addr)
    ),
  };
};

/** What a save writes, detached from the store: `logout` replaces these fields. */
const snapshotWallet = (wallet: WalletState): SaveSource => ({
  wallet: {
    privateAccounts: [...wallet.privateAccounts],
    lastPayTo: wallet.lastPayTo,
    lastActiveAccount: wallet.lastActiveAccount,
    wc: { ...wallet.wc },
  },
  known: knownAddresses,
});

/** Serializes wallet-record writes across tabs (Web Locks); a plain call where unsupported. */
const withWalletWriteLock = <T>(fn: () => Promise<T>): Promise<T> => {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  return locks ? locks.request("awallet-wallet-write", fn) : fn();
};

const getRequiredLocalStorage = (key: string): string => {
  const value = localStorage.getItem(key);
  if (value === null) {
    throw new Error(`${key} not found in localStorage`);
  }
  return value;
};
/**
 * Adds an account unless one with the same address is already in the wallet. A second copy
 * would survive "delete account" and shadow the first one (AW-2026-089), so every way of adding
 * an account (ed25519, HD, multisig, Ledger, watch, ...) goes through here, and it runs before
 * the mutation changes anything else. The one exception is a watch-only entry, which an account
 * that can sign for the same address replaces in place.
 */
const pushNewAccount = (state: WalletState, account: WalletAccount): void => {
  const index = state.privateAccounts.findIndex((a) => a.addr === account.addr);
  if (index === -1) {
    state.privateAccounts.push(account);
    return;
  }
  if (isWatchOnlyAccount(state.privateAccounts[index]) && !isWatchOnlyAccount(account)) {
    // Keep what was loaded for the watched address so it need not be fetched again.
    const watched = state.privateAccounts[index];
    state.privateAccounts.splice(index, 1, { ...account, data: account.data ?? watched.data });
    return;
  }
  throw new Error("This account is already present in the wallet");
};

/** The saved WalletConnect v1 connections of a wallet, encrypted with its new password. */
const reencryptConnections = async (
  name: string,
  oldPass: string,
  newPass: string
): Promise<{ id: string; data: string }[]> => {
  const connections: { id: string; data: string }[] = [];
  for (const { id, data } of await db.wc.where({ name }).toArray()) {
    try {
      const plain = await decryptWalletData(data, oldPass);
      connections.push({ id, data: await encryptWalletData(plain, newPass) });
    } catch (error) {
      // Unreadable already before; it must not prevent the password change.
      console.error("Failed to re-encrypt a WalletConnect v1 session", error);
    }
  }
  return connections;
};

const mutations: MutationTree<WalletState> = {
  setTransaction(state, transaction: algosdk.indexerModels.Transaction) {
    state.transaction = transaction;
  },
  lastPayTo(state, addr: string) {
    state.lastPayTo = addr;
  },
  lastActiveAccount(state, addr: string) {
    const current = state.privateAccounts.find((a) => a.addr == addr);
    if (current) {
      state.lastActiveAccount = addr;
      state.lastActiveAccountName = current.name ?? "";
    }
  },
  addPrivateAccount(state, { name, secret }: AddPrivateAccountPayload) {
    const addr = String(secret.addr);
    const account: WalletAccount = {
      ...secret,
      addr,
      address: addr,
      name,
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addArc200Asset(state, { addr, arc200Info, network }: AddArc200AssetPayload) {
    const acc = state.privateAccounts.find((x) => x.addr == addr);
    if (!acc) {
      console.error(`Account ${addr} not found while adding ARC-200 asset.`);
      return;
    }
    const networkData = ensureAccountNetworkData(acc, network);
    if (!networkData.arc200) networkData.arc200 = {};
    networkData.arc200[arc200Info.arc200id] = arc200Info;
  },
  updateArc200Balance(
    state,
    { addr, network, arc200Id, balance }: UpdateArc200BalancePayload
  ) {
    const acc = state.privateAccounts.find((x) => x.addr == addr);
    if (!acc) {
      console.error(
        `Account ${addr} not found while updating ARC-200 balance.`
      );
      return;
    }
    const networkData = ensureAccountNetworkData(acc, network);
    if (!networkData.arc200) networkData.arc200 = {};
    const existingAsset = networkData.arc200[arc200Id];
    if (!existingAsset) {
      throw Error(`Asset with id ${arc200Id} is not present to the wallet.`);
    }
    const normalizedBalance =
      typeof balance === "bigint" ? balance : BigInt(balance);
    existingAsset.balance = normalizedBalance;
  },
  addPublicAccount(state, { name, addr }: PublicAccountPayload) {
    const acc: WalletAccount = { name, addr, address: addr };
    pushNewAccount(state, acc);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  deleteAccount(state, { addr }: PublicAccountPayload) {
    removeAccountByAddr(state.privateAccounts, addr);
  },
  setPrivateAccount(state, { info, network }: SetPrivateAccountPayload) {
    const normalizedAddress = info.address ?? info.addr;
    if (!normalizedAddress) {
      console.error("Error storing account. Address is missing");
      return;
    }
    info.address = normalizedAddress;
    info.addr = normalizedAddress;

    let acc = state.privateAccounts.find((x) => x.addr == normalizedAddress);
    if (!acc) {
      acc = state.privateAccounts.find(
        (x) => x.addr == normalizedAddress && x.name == info.name
      );
    }
    if (!acc) {
      acc = state.privateAccounts.find((x) => x.addr == normalizedAddress);
    }
    if (!acc || !acc.addr) {
      console.error(
        `Error storing account. Address ${normalizedAddress} not found`
      );
      return;
    }

    const networkData = ensureAccountNetworkData(acc, network);
    const accountInfo = info as Partial<IAccountData>;
    const writableData = networkData as Record<AccountDataKey, unknown>;
    for (const rawKey of Object.keys(accountInfo)) {
      if (!isAccountDataKey(rawKey)) continue;
      const key = rawKey as AccountDataKey;
      const value = accountInfo[key as keyof IAccountData];
      if (value === undefined) continue;
      writableData[key] = value;
      if (key === "rekeyedTo" && typeof value === "string") {
        if (
          acc.rekeyedTo === normalizedAddress ||
          value === normalizedAddress
        ) {
          delete acc.rekeyedTo;
        }
      }
    }
  },
  setAccountRekey(
    state,
    { addr, network, rekeyedTo }: SetAccountRekeyPayload
  ) {
    const acc = state.privateAccounts.find((x) => x.addr == addr);
    if (!acc) {
      console.error(`Error updating rekey info. Address ${addr} not found`);
      return;
    }
    const networkData = ensureAccountNetworkData(acc, network);
    if (rekeyedTo) {
      networkData.rekeyedTo = rekeyedTo;
    } else {
      delete networkData.rekeyedTo;
    }
  },
  addEmailPasswordAccount(
    state,
    {
      name,
      savePassword,
      email,
      genAccount,
      network,
    }: AddEmailPasswordAccountPayload
  ) {
    const addr = String(genAccount.addr);
    const account: WalletAccount = {
      addr,
      address: addr,
      savePassword,
      name,
      email,
      network,
      type: "emailPwd",
    };
    if (savePassword) {
      account.sk = genAccount.sk;
    }
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addMultiAccount(
    state,
    { addr, params, name, network }: AddMultiAccountPayload
  ) {
    const multsigaddr: WalletAccount = {
      addr,
      address: addr,
      name,
      params,
      network,
      type: "msig",
    };
    pushNewAccount(state, multsigaddr);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  add2FAAccount(
    state,
    {
      params,
      addr,
      name,
      primaryAccount,
      recoveryAccount,
      twoFactorAccount,
      network,
    }: Add2FAAccountPayload
  ) {
    const multsigaddr: WalletAccount = {
      addr,
      address: addr,
      name,
      params,
      type: "2fa",
      primaryAccount,
      recoveryAccount,
      twoFactorAccount,
      network,
    };
    pushNewAccount(state, multsigaddr);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  add2FAApiAccount(
    state,
    {
      addr,
      name,
      primaryAccount,
      recoveryAccount,
      multisigAccount,
      network,
      twoFactorAuthProvider,
    }: Add2FAApiAccountPayload
  ) {
    const multsigaddr: WalletAccount = {
      addr,
      address: addr,
      name: `2FA ${name}`,
      type: "2faApi",
      primaryAccount,
      recoveryAccount,
      multisigAccount,
      network,
      isHidden: true,
      twoFactorAuthProvider,
    };
    pushNewAccount(state, multsigaddr);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addLedgerAccount(
    state,
    { name, addr, addr0, slot, network }: AddLedgerAccountPayload
  ) {
    const account: WalletAccount = {
      name,
      addr,
      address: addr,
      addr0,
      slot,
      network,
      type: "ledger",
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addWalletConnectAccount(
    state,
    { name, addr, session, network }: AddWalletConnectAccountPayload
  ) {
    const account: WalletAccount = {
      name,
      addr,
      address: addr,
      session,
      network,
      ver: "1",
      type: "wc",
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addWalletConnect2Account(
    state,
    { name, addr, session, network }: AddWalletConnectAccountPayload
  ) {
    const account: WalletAccount = {
      name,
      addr,
      address: addr,
      session,
      network,
      ver: "2",
      type: "wc",
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addHdWalletAccount(
    state,
    {
      name,
      addr,
      mnemonic,
      hdAccountIndex,
      network,
      backedUp,
    }: AddHdWalletAccountMutationPayload
  ) {
    const account: WalletAccount = {
      addr,
      address: addr,
      name,
      network,
      type: "hd",
      hdMnemonic: mnemonic,
      hdRootAddr: addr,
      hdAccountIndex,
      backedUp,
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  addFalconAccount(
    state,
    {
      name,
      addr,
      mnemonic,
      publicKey,
      privateKey,
      network,
      backedUp,
    }: AddFalconAccountMutationPayload
  ) {
    const account: WalletAccount = {
      addr,
      address: addr,
      name,
      network,
      type: "falcon1024",
      falconMnemonic: mnemonic,
      falconPublicKey: publicKey,
      falconPrivateKey: privateKey,
      backedUp,
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  setAccountBackedUp(state, { addr }: { addr: string }) {
    const acc = state.privateAccounts.find((x) => x.addr == addr);
    if (!acc) {
      console.error(`Error marking account as backed up. Address ${addr} not found`);
      return;
    }
    acc.backedUp = true;
  },
  addHdWalletChildAccount(
    state,
    {
      name,
      addr,
      hdRootAddr,
      hdAccountIndex,
      network,
    }: AddHdWalletChildAccountMutationPayload
  ) {
    const account: WalletAccount = {
      addr,
      address: addr,
      name,
      network,
      type: "hd",
      hdRootAddr,
      hdAccountIndex,
    };
    pushNewAccount(state, account);
    state.lastActiveAccount = addr;
    state.lastActiveAccountName = name;
  },
  // Apply what a save merged in from another tab to the live list (not a wholesale replace,
  // which would drop an account created while the save was awaiting).
  applyAccountMerge(
    state,
    {
      added,
      removed,
      upgraded,
    }: { added: WalletAccount[]; removed: string[]; upgraded: WalletAccount[] }
  ) {
    for (const account of upgraded) {
      const index = state.privateAccounts.findIndex((a) => a.addr === account.addr);
      if (index !== -1 && isWatchOnlyAccount(state.privateAccounts[index])) {
        state.privateAccounts.splice(index, 1, account);
      }
    }
    for (const account of added) {
      if (!state.privateAccounts.some((a) => a.addr === account.addr)) {
        state.privateAccounts.push(account);
      }
    }
    if (removed.length > 0) {
      state.privateAccounts = state.privateAccounts.filter(
        (a) => !removed.includes(a.addr)
      );
    }
  },
  setPrivateAccounts(state, accts?: WalletAccount[]) {
    if (accts) {
      for (const acct of accts) {
        if (typeof acct.addr !== "string") {
          // Legacy/malformed persisted data: addr was serialized as an
          // algosdk.Address-shaped object instead of a string. The static
          // WalletAccount type says addr is always a string, but data loaded
          // from IndexedDB/JSON predates that guarantee, so this reads the
          // actual runtime shape via a local structural type rather than `any`.
          const pk = (acct.addr as unknown as { publicKey?: Uint8Array })
            ?.publicKey;
          if (pk) {
            const buffer = Buffer.from(Object.values(pk));
            const obj = new algosdk.Address(buffer);
            acct.addr = obj.toString();
          }
        }
        // JSON turned the key bytes into plain objects (AW-2026-128).
        restoreKeyBytes(acct);
      }
      state.privateAccounts = accts;
    } else {
      state.privateAccounts = [];
    }
  },
  setWC(state, wc?: WalletConnectStorage) {
    if (wc) {
      state.wc = wc;
    } else {
      state.wc = {};
    }
  },
  logout(state) {
    state.pass = "";
    state.time = 0;
    state.isOpen = false;
    state.privateAccounts = [];
    state.lastActiveAccount = "";
    state.lastActiveAccountName = "";
    state.lastPayTo = "";
    // Wallet-scoped WalletConnect key/value storage (see WCKeyValueStore) —
    // must not linger in memory once the wallet closes, so it can't leak
    // into a differently-opened wallet before openWallet's setWC runs.
    state.wc = {};
  },
  prolong(state) {
    state.time = new Date();
  },
  setIsOpen(state, { name, pass }: SetIsOpenPayload) {
    state.isOpen = true;
    state.name = name;
    if (!localStorage.getItem("rs1"))
      localStorage.setItem(
        "rs1",
        cryptoRandomString({ length: 30, type: "alphanumeric" })
      );
    if (!localStorage.getItem("rs2"))
      localStorage.setItem(
        "rs2",
        cryptoRandomString({ length: 30, type: "alphanumeric" })
      );
    const rs1 = getRequiredLocalStorage("rs1");
    const dataencoded = CryptoJS.AES.encrypt(pass, rs1);

    state.pass = dataencoded.toString();

    state.time = new Date();
  },
  wcSetItem(state, { key, value }: { key: string; value: unknown }) {
    state.wc[key] = safeJsonStringify(value);
  },
  wcRemoveItem(state, { key }: { key: string }) {
    delete state.wc[key];
  },
};
type WalletActionContext = ActionContext<WalletState, RootState>;
 
// `_payload: any` is unavoidable here: actionHandlers below is a single object
// literal mixing dozens of action methods whose concrete payload types are all
// different and mutually incompatible under TS's contravariant
// function-parameter checking (verified: substituting `unknown` here makes
// every single concrete handler fail assignability against this shared
// signature, since a method-shorthand property's type is checked strictly,
// not bivariantly, against a plain function-typed property in a mapped
// Record). The individually precise payload/return types are still enforced
// on each handler's own declaration; this signature only exists to let a
// heterogeneous set of handlers live in one Record before being cast to
// Vuex's own ActionTree<...> (which uses the same `any`-based escape hatch
// internally for the same structural reason).
type WalletActionHandler = (
  this: Store<RootState>,
  _context: WalletActionContext,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _payload?: any
) => unknown;
 

const actionHandlers: Record<string, WalletActionHandler> = {
  async setTransaction(
    { commit },
    { transaction }: { transaction: algosdk.indexerModels.Transaction }
  ) {
    commit("setTransaction", transaction);
  },
  async lastPayTo({ commit, dispatch }, { addr }: { addr: string }) {
    commit("lastPayTo", addr);
    await dispatch("saveWallet");
  },
  async lastActiveAccount({ commit, dispatch }, { addr }: { addr: string }) {
    await commit("lastActiveAccount", addr);
    await dispatch("saveWallet");
  },
  async getAccount(_context, { addr }: { addr: string }) {
    return this.state.wallet.privateAccounts.find((a) => a.addr == addr);
  },
  async getSK(_context, { addr, env }: { addr: string; env?: string }) {
    // `env`: the network the transaction is for; defaults to the selected one (AW-2026-088).
    const network = String(env ?? this.state.config.env);
    // Follow the rekey chain iteratively with cycle detection, so a
    // multi-hop rekey loop (A→B→A) recorded in local state cannot cause
    // unbounded recursion (audit finding AW-2026-019).
    const visited = new Set<string>();
    let currentAddr = addr;
    for (;;) {
      if (visited.has(currentAddr)) {
        console.error("Rekey cycle detected while resolving signing key", addr);
        return undefined;
      }
      visited.add(currentAddr);
      const account = this.state.wallet.privateAccounts.find(
        (a) => a.addr == currentAddr
      );
      if (!account) {
        return undefined;
      }
      const rekeyedTo = account.data?.[network]?.rekeyedTo;
      if (rekeyedTo && rekeyedTo != currentAddr) {
        currentAddr = rekeyedTo;
        continue;
      }
      if (account.sk) {
        return Uint8Array.from(toKeyBytes(account.sk));
      }
      return undefined;
    }
  },
  async logout({ commit, dispatch }) {
    // Work started before now (a decryption, a signature) must not add anything any more; the
    // number goes up once more together with the `logout` commit.
    nextWalletSession();
    // First, before any await: a Ledger request must not start or complete into
    // a session that is closing.
    commit("signer/ledgerPendingReset", null, { root: true });
    // Signed-transaction cache (may hold dApp-supplied pre-signed blobs): not for the next
    // session to see (AW-2026-065).
    commit("signer/clearSignedCache", null, { root: true });
    try {
      wc.clear();
    } catch (err) {
      console.error("Failed to clear WalletConnect v1 state", err);
    }
    clearDerivedKeys();
    // Must fully tear down the live WalletConnect v2 clients (wc + wcClient
    // modules) on logout, not just this module's own state: those modules
    // keep a WalletKit/UniversalProvider instance alive with the previous
    // wallet's sessions/pairings/keys cached in memory, and only read
    // storage once at init() — leaving them running would let a different
    // wallet opened afterwards inherit stale WalletConnect state instead of
    // starting clean. Each reset is best-effort and must never block the
    // rest of logout (e.g. state.pass/privateAccounts still being cleared)
    // if WalletConnect's own teardown throws.
    // Biatec Direct first and on its own: a pending popup request must be answered (4001) and
    // its channel closed even if another transport's teardown throws.
    try {
      await dispatch("direct/reset", null, { root: true });
    } catch (err) {
      console.error("Failed to reset direct module state", err);
    }
    // Logins signed for the router etc. must not outlive the open wallet.
    commit("arc14/reset", null, { root: true });
    try {
      await dispatch("wc/reset", null, { root: true });
      await dispatch("liquid/reset", null, { root: true });
    } catch (err) {
      console.error("Failed to reset wc module state", err);
    }
    try {
      await dispatch("wcClient/reset", null, { root: true });
    } catch (err) {
      console.error("Failed to reset wcClient module state", err);
    }
    // Together and without an await: a save that is still running belongs to the old session.
    endWalletSession();
    commit("logout");
    // Again, last: something signed during the awaits above may have derived keys once more, or
    // cached its signature.
    clearDerivedKeys();
    commit("signer/clearSignedCache", null, { root: true });
  },
  async prolong({ commit }) {
    await commit("prolong");
  },
  async addArc200Asset(
    { dispatch, commit },
    { addr, arc200Info }: { addr: string; arc200Info: Arc200Info }
  ) {
    await commit("prolong");
    if (!addr) {
      dispatch("toast/openError", "addr is empty", {
        root: true,
      });
      return false;
    }

    await commit("addArc200Asset", {
      addr,
      arc200Info,
      network: this.state.config.env,
    });
    await dispatch("saveWallet");
    return true;
  },
  async updateArc200Balance(
    { dispatch, commit },
    {
      addr,
      arc200Id,
      balance,
    }: {
      addr: string;
      arc200Id: string;
      balance: number;
    }
  ) {
    if (!addr) {
      dispatch("toast/openError", "addr is empty", {
        root: true,
      });
      return false;
    }
    if (!arc200Id) {
      dispatch("toast/openError", "arc200Id is empty", {
        root: true,
      });
      return false;
    }

    await commit("updateArc200Balance", {
      addr,
      arc200Id,
      network: this.state.config.env,
      balance,
    });
    await dispatch("saveWallet");
    return true;
  },
  async addPrivateAccount(
    { dispatch, commit },
    { mn, name }: { mn: string; name: string }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    try {
      const secret = algosdk.mnemonicToSecretKey(mn);
      await commit("addPrivateAccount", {
        name,
        secret,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async addPublicAccount(
    { dispatch, commit },
    { name, addr }: PublicAccountPayload
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    try {
      await commit("addPublicAccount", {
        name,
        addr,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async deleteAccount(
    { dispatch, commit },
    { name, addr, pass }: DeleteAccountPayload
  ) {
    if (!addr) {
      dispatch("toast/openError", "Plase define account addr", {
        root: true,
      });
      return false;
    }
    if (!this.state.wallet.privateAccounts.some((a) => a.addr === addr)) {
      dispatch("toast/openError", "Account not found in the wallet", {
        root: true,
      });
      return false;
    }
    const accounts = this.state.wallet.privateAccounts;
    // An HD root holds the only copy of the mnemonic its derived accounts sign with (AW-2026-119).
    if (accountDeletionBlocker(accounts, addr) === "hd_children") {
      dispatch(
        "toast/openError",
        "This HD root account still has derived accounts. Delete the derived accounts first.",
        { root: true }
      );
      return false;
    }
    // Deleting an account that holds its own key is as irreversible as destroying the wallet: the
    // password is required again, so an unattended unlocked session cannot do it (AW-2026-119).
    const target = accounts.find((a) => a.addr === addr);
    const session = currentWalletSession();
    if (target && accountHoldsSecret(target)) {
      if (!pass || !(await dispatch("checkPassword", { pass }))) {
        dispatch("toast/openError", "Wrong password", { root: true });
        return false;
      }
      // Closed while the password was checked: nothing is deleted (AW-2026-131).
      if (session !== currentWalletSession()) return false;
    }
    const removedIndex = accounts.findIndex((a) => a.addr === addr);
    // Every copy of the address is removed, so every copy is put back.
    const removed = accounts.filter((a) => a.addr === addr);
    // Puts back only the removed accounts: other state may have changed while the save ran.
    const restoreRemoved = () => {
      const current = this.state.wallet.privateAccounts;
      if (!removed.length || current.some((a) => a.addr === addr)) return;
      // The wallet was closed meanwhile: never put a key back into a locked wallet (AW-2026-131).
      if (session !== currentWalletSession()) return;
      const next = [...current];
      next.splice(Math.min(removedIndex, next.length), 0, ...removed);
      commit("setPrivateAccounts", next);
    };
    if (target && isWatchOnlyAccount(target)) deletedWatchOnly.add(addr);
    try {
      await commit("deleteAccount", {
        name,
        addr,
        network: this.state.config.env,
      });
      // An explicit delete may leave the wallet without accounts: the empty-list guard of
      // saveWallet only protects a wallet that is not loaded yet (AW-2026-118).
      const saved = await dispatch("saveWallet", { allowEmpty: true });
      if (!saved) {
        // Not persisted: keep the account in this session instead of reporting a delete that the
        // next unlock would undo.
        restoreRemoved();
        dispatch(
          "toast/openError",
          "The account could not be deleted because the wallet could not be saved.",
          { root: true }
        );
        return false;
      }
      if (this.state.wallet.privateAccounts.some((a) => a.addr === addr)) {
        dispatch(
          "toast/openError",
          "The key of this account was imported in another tab, so the account was kept. Delete it again with your password if you do not need the key.",
          { root: true }
        );
        return false;
      }
      return true;
    } catch (error) {
      // A throwing save must not leave the account removed in memory only.
      restoreRemoved();
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
      return false;
    } finally {
      deletedWatchOnly.delete(addr);
    }
  },
  async addEmailPasswordAccount(
    { dispatch, commit },
    {
      name,
      savePassword,
      email,
      password,
    }: { name: string; savePassword: boolean; email: string; password: string }
  ) {
    if (!name) {
      throw Error("Plase set account name");
    }
    try {
      const session = currentWalletSession();
      const init = `ARC-0076-${email}-${password}-0-PBKDF2-999999`;
      const salt = `ARC-0076-${email}-0-PBKDF2-999999`;
      const iterations = 999999;
      if (!window || !window.crypto || !window.crypto.subtle) {
        throw Error("Crypto API in browser is not available");
      }
      const cryptoKey = await window.crypto.subtle.importKey(
        "raw",
        Buffer.from(init, "utf-8"),
        "PBKDF2",
        false,
        ["deriveBits", "deriveKey"]
      );
      const masterBits = await window.crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          salt: Buffer.from(salt, "utf-8"),
          iterations: iterations,
        },
        cryptoKey,
        256
      );
      const uint8 = new Uint8Array(masterBits);
      const mnemonic = algosdk.mnemonicFromSeed(uint8);
      const genAccount = algosdk.mnemonicToSecretKey(mnemonic);
      assertSameWalletSession(session);
      await commit("addEmailPasswordAccount", {
        name,
        savePassword,
        email,
        genAccount,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
      throw error;
    }
  },
  async addHdWalletAccount(
    { dispatch, commit },
    {
      name,
      mnemonic,
      accountIndex,
      backedUp,
    }: {
      name: string;
      mnemonic?: string;
      accountIndex?: number;
      backedUp?: boolean;
    }
  ) {
    if (!name) {
      throw Error("Plase set account name");
    }
    try {
      const finalMnemonic = mnemonic?.trim() || generateHdMnemonic();
      if (!isValidHdMnemonic(finalMnemonic)) {
        throw Error("Mnemonic is not a valid BIP-39 phrase");
      }
      const hdAccountIndex = accountIndex ?? 0;
      const session = currentWalletSession();
      const addr = await hdDeriveAddress(finalMnemonic, hdAccountIndex, 0);
      assertSameWalletSession(session);
      await commit("addHdWalletAccount", {
        name,
        addr,
        mnemonic: finalMnemonic,
        hdAccountIndex,
        network: this.state.config.env,
        backedUp: backedUp ?? false,
      });
      await dispatch("saveWallet");
      return addr;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
      throw error;
    }
  },
  async addFalconAccount(
    { dispatch, commit },
    {
      name,
      mnemonic,
      backedUp,
    }: {
      name: string;
      mnemonic?: string;
      backedUp?: boolean;
    }
  ) {
    if (!name) {
      throw Error("Plase set account name");
    }
    try {
      const finalMnemonic = mnemonic?.trim() || generateFalconMnemonic();
      if (!isValidFalconMnemonic(finalMnemonic)) {
        throw Error("Mnemonic is not a valid 25-word Algorand phrase");
      }
      const session = currentWalletSession();
      const keyPair = await falconKeyPairFromMnemonic(finalMnemonic);
      assertSameWalletSession(session);
      const addr = falconAddressFromPublicKey(keyPair.publicKey);
      const exists = this.state.wallet.privateAccounts.some(
        (a) => a.addr === addr
      );
      if (exists) {
        throw Error("This account is already present in the wallet");
      }
      await commit("addFalconAccount", {
        name,
        addr,
        mnemonic: finalMnemonic,
        publicKey: keyPair.publicKey,
        privateKey: keyPair.privateKey,
        network: this.state.config.env,
        backedUp: backedUp ?? false,
      });
      await dispatch("saveWallet");
      return addr;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
      throw error;
    }
  },
  async markAccountBackedUp({ dispatch, commit }, { addr }: { addr: string }) {
    if (!addr) {
      throw Error("Plase set account address");
    }
    await commit("setAccountBackedUp", { addr });
    await dispatch("saveWallet");
    return true;
  },
  async addHdWalletChildAccount(
    { dispatch, commit },
    {
      name,
      hdRootAddr,
      hdAccountIndex,
    }: { name: string; hdRootAddr: string; hdAccountIndex: number }
  ) {
    if (!name) {
      throw Error("Plase set account name");
    }
    try {
      const rootAccount = this.state.wallet.privateAccounts.find(
        (a) => a.addr === hdRootAddr && a.hdMnemonic
      );
      if (!rootAccount?.hdMnemonic) {
        throw Error("HD wallet root account was not found");
      }
      const exists = this.state.wallet.privateAccounts.some(
        (a) =>
          a.hdRootAddr === hdRootAddr && a.hdAccountIndex === hdAccountIndex
      );
      if (exists) {
        throw Error("This iteration has already been generated");
      }
      const session = currentWalletSession();
      const addr = await hdDeriveAddress(
        rootAccount.hdMnemonic,
        hdAccountIndex,
        0
      );
      assertSameWalletSession(session);
      await commit("addHdWalletChildAccount", {
        name,
        addr,
        hdRootAddr,
        hdAccountIndex,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return addr;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
      throw error;
    }
  },
  async addMultiAccount(
    { dispatch, commit },
    { params, name }: { params: MultisigMetadata; name: string }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    try {
      // algosdk v3 returns an Address object; the store (and every lookup by address) uses the string.
      const multsigaddr = algosdk.multisigAddress(params).toString();

      await commit("addMultiAccount", {
        addr: multsigaddr,
        params,
        name,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);

      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async add2FAAccount(
    { dispatch, commit },
    {
      name,
      primaryAccount,
      recoveryAccount,
      twoFactorAccount,
      twoFactorAuthProvider,
    }: {
      name: string;
      primaryAccount: string;
      recoveryAccount: string;
      twoFactorAccount: string;
      twoFactorAuthProvider: string;
    }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    try {
      const addrs = [primaryAccount, recoveryAccount, twoFactorAccount].sort();
      const params = {
        version: 1,
        threshold: 2,
        addrs,
      };
      const multisigAccount = algosdk.multisigAddress(params).toString();

      await commit("add2FAApiAccount", {
        addr: twoFactorAccount,
        name,
        primaryAccount,
        recoveryAccount,
        multisigAccount,
        twoFactorAuthProvider,
        network: this.state.config.env,
      });

      await commit("add2FAAccount", {
        addr: multisigAccount,
        params,
        name,
        primaryAccount,
        recoveryAccount,
        twoFactorAccount,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async addLedgerAccount(
    { dispatch, commit },
    {
      name,
      addr,
      addr0,
      slot,
    }: { name: string; addr: string; addr0: string; slot: number }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    try {
      await commit("addLedgerAccount", {
        name,
        addr,
        addr0,
        slot,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async addWalletConnectAccount(
    { dispatch, commit },
    { name, addr, session }: { name: string; addr: string; session: unknown }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    try {
      await commit("addWalletConnectAccount", {
        name,
        addr,
        session,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async addWalletConnect2Account(
    { dispatch, commit },
    { name, addr, session }: { name: string; addr: string; session: unknown }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set account name", {
        root: true,
      });
      return false;
    }
    if (!addr) {
      dispatch("toast/openError", "Address is missing", {
        root: true,
      });
      return false;
    }
    if (!session) {
      dispatch("toast/openError", "Session data is missing", {
        root: true,
      });
      return false;
    }
    try {
      await commit("addWalletConnect2Account", {
        name,
        addr,
        session,
        network: this.state.config.env,
      });
      await dispatch("saveWallet");
      return true;
    } catch (error) {
      console.error("error", error);
      dispatch(
        "toast/openError",
        "Account has not been created: " + toErrorMessage(error),
        {
          root: true,
        }
      );
    }
  },
  async updateAccount(
    { dispatch, commit },
    { info }: { info: WalletAccount & { address?: string } }
  ) {
    if (!info) {
      return false;
    }
    await commit("setPrivateAccount", { info, network: this.state.config.env });
    await dispatch("saveWallet");
  },
  // Detects whether the account's on-chain auth-addr (rekey target) differs
  // from what is stored locally, keeps rekeyedTo in sync (including clearing
  // it once a rekey is reversed), and warns if the account that is now
  // authoritative for signing is missing or lacks signing material in the
  // wallet. Works for every account type (sk, msig, ledger, wc).
  async syncAccountSigner(
    { dispatch, commit },
    { addr, silent }: { addr: string; silent?: boolean }
  ) {
    const network = String(this.state.config.env);
    const acc = this.state.wallet.privateAccounts.find((a) => a.addr == addr);
    if (!acc) return;
    const networkData = acc.data?.[network];
    const authAddr = networkData?.["auth-addr"];
    const currentRekey =
      typeof authAddr === "string" && authAddr.length > 0 && authAddr !== addr
        ? authAddr
        : undefined;

    if ((networkData?.rekeyedTo ?? undefined) !== currentRekey) {
      await commit("setAccountRekey", {
        addr,
        network,
        rekeyedTo: currentRekey,
      });
      await dispatch("saveWallet");
      if (currentRekey) {
        await dispatch(
          "toast/openSuccess",
          `Information about rekeying to address ${currentRekey} has been stored`,
          { root: true }
        );
      } else {
        await dispatch(
          "toast/openSuccess",
          "Account is no longer rekeyed. Local rekey information has been cleared.",
          { root: true }
        );
      }
    }

    const signatorAddr = currentRekey ?? addr;
    const signatorAccount = this.state.wallet.privateAccounts.find(
      (a) => a.addr == signatorAddr
    );
    if (!signatorAccount) {
      if (!silent) {
        await dispatch(
          "toast/openError",
          `This account is currently signed by ${signatorAddr}, which is not present in your wallet. Add that account (e.g. import its multisig configuration) so you are able to sign transactions.`,
          { root: true }
        );
      }
      return;
    }
    const hasSigningMaterial =
      Boolean(signatorAccount.sk) ||
      Boolean(signatorAccount.params) ||
      signatorAccount.type === "ledger" ||
      signatorAccount.type === "wc" ||
      signatorAccount.type === "hd" ||
      signatorAccount.type === "falcon1024";
    if (!hasSigningMaterial && !silent) {
      await dispatch(
        "toast/openError",
        `Signing information for ${signatorAddr} is incomplete in your wallet.`,
        { root: true }
      );
    }
  },
  async changePassword(
    { commit, dispatch },
    {
      passw1,
      passw2,
      passw3,
    }: { passw1: string; passw2: string; passw3: string }
  ) {
    if (passw2 != passw3) {
      dispatch("toast/openError", "Passwords does not match", {
        root: true,
      });
      return;
    }
    const name = this.state.wallet.name;
    if (!name) {
      dispatch("toast/openError", "Wallet name not found", {
        root: true,
      });
      return;
    }

    if (rejectWeakPassword(dispatch, passw2)) return;
    // Verify the old password without reopening the wallet: reopening would replace the
    // in-memory accounts and discard one that is not saved yet.
    const session = currentWalletSession();
    const check = await dispatch("checkPassword", { pass: passw1 });
    if (!check) {
      dispatch("toast/openError", "Password is incorrect", {
        root: true,
      });
      return;
    }

    const saved = await withWalletWriteLock(async () => {
      // The wallet was closed while the password was checked: nothing is changed (AW-2026-131).
      if (session !== currentWalletSession()) return false;
      const snapshot = snapshotWallet(this.state.wallet);
      const walletRecord = await db.wallets.get({ name });
      if (!walletRecord || walletRecord.id === undefined) {
        dispatch("toast/openError", "Wallet record not found", {
          root: true,
        });
        return false;
      }
      // Re-read under the lock: keep shared items another tab (e.g. the Biatec Direct popup)
      // persisted since openWallet loaded this tab's copy.
      let merged: Awaited<ReturnType<typeof serializeWalletMergingSharedItems>>;
      try {
        merged = await serializeWalletMergingSharedItems(
          () =>
            session === currentWalletSession()
              ? { wallet: this.state.wallet, known: knownAddresses }
              : snapshot,
          walletRecord.data,
          passw1
        );
      } catch (error) {
        if (!(error instanceof PersistedWalletUnreadableError)) throw error;
        dispatch("toast/openError", "Wallet record changed, try again", {
          root: true,
        });
        return false;
      }
      walletRecord.data = await encryptWalletData(merged.data, passw2);
      const { id, data } = walletRecord;
      const connections = await reencryptConnections(name, passw1, passw2);
      // Together, so the wallet and its connections never need different passwords.
      await db.transaction("rw", db.wallets, db.wc, async () => {
        await db.wallets.update(id, { data });
        for (const connection of connections) {
          // Does nothing for a connection that was ended meanwhile.
          await db.wc.update(connection.id, { data: connection.data });
        }
      });
      // Stored, but the wallet was closed meanwhile: it must not be opened again (AW-2026-131).
      if (session !== currentWalletSession()) return true;
      commit("applyAccountMerge", merged);
      rememberAddresses(merged.addresses);
      // state.pass must wrap the new password before the lock is released: a save queued behind
      // this one reads it inside the lock, and with the old password it would fail to decrypt
      // the record just re-encrypted (AW-2026-025 / -060).
      commit("setIsOpen", { name, pass: passw2 });
      return true;
    });
    if (!saved) return;
    return true;
  },
  async saveWallet(
    { dispatch, commit },
    payload?: { allowEmpty?: boolean }
  ) {
    const readSessionPassword = async () => {
      const rs1 = getRequiredLocalStorage("rs1");
      const decryptedData = await CryptoJS.AES.decrypt(this.state.wallet.pass, rs1);
      return decryptedData.toString(CryptoJS.enc.Utf8);
    };

    const sessionPass = await readSessionPassword();
    if (!sessionPass) {
      // password not yet initialized
      return false;
    }

    if (!this.state.wallet.name) {
      dispatch("toast/openError", "Wallet not found", {
        root: true,
      });
      return false;
    }

    if (
      !this.state.wallet.privateAccounts ||
      (this.state.wallet.privateAccounts.length == 0 && !payload?.allowEmpty)
    ) {
      return false; // check not to empty the wallet
    }
    // What this save is for. If the wallet is closed before the save is done, this is still written
    // (a new key must not be lost), but nothing goes back into the store (AW-2026-131).
    const session = currentWalletSession();
    const name = this.state.wallet.name;
    const snapshot = snapshotWallet(this.state.wallet);
    const isCurrent = () => session === currentWalletSession();
    return withWalletWriteLock(async () => {
      // Read inside the lock: a password change that ran just before us has re-keyed state.pass.
      const pass = isCurrent() ? await readSessionPassword() : sessionPass;
      if (!pass) return false;
      const walletRecord = await db.wallets.get({ name });
      if (!walletRecord) {
        // The record is gone (the wallet was destroyed in another window): nothing is stored any
        // more, so say so instead of letting an "account created" go unnoticed (AW-2026-119).
        if (isCurrent() && this.state.wallet.isOpen) {
          dispatch(
            "toast/openError",
            "This wallet no longer exists in this browser, so changes cannot be saved. Back up any new account and sign in again.",
            { root: true }
          );
        }
        return false;
      }
      if (!walletRecord || !walletRecord.id) {
        dispatch("toast/openError", "Error in wallet record update", {
          root: true,
        });
        return false;
      }
      if (this.state.wallet) {
        // Shared wc items: keep what is persisted (another tab may have changed it).
        let merged: Awaited<ReturnType<typeof serializeWalletMergingSharedItems>>;
        try {
          merged = await serializeWalletMergingSharedItems(
            () =>
              isCurrent()
                ? { wallet: this.state.wallet, known: knownAddresses }
                : snapshot,
            walletRecord.data,
            pass
          );
        } catch (error) {
          if (!(error instanceof PersistedWalletUnreadableError)) throw error;
          // The record no longer opens with this tab's password (changed or replaced in another
          // tab): never overwrite it (AW-2026-060). The session is kept, not logged out, so a key
          // created here but not yet saved is not discarded and can still be backed up. The error is
          // shown on every refused save: failing loudly beats silently losing a new key.
          dispatch(
            "toast/openError",
            "The wallet was changed in another window and could not be saved here. Back up any new account, then sign in again.",
            { root: true }
          );
          return false;
        }
        const dataencoded = await encryptWalletData(
          merged.data,
          pass,
          walletRecord.data
        );
        if (walletRecord && dataencoded) {
          walletRecord.data = dataencoded;
          await db.wallets.update(walletRecord.id, walletRecord);
          if (!isCurrent()) return true;
          // Adopt accounts another tab added, so this tab shows (and keeps saving) them.
          if (merged.privateAccounts !== this.state.wallet.privateAccounts) {
            commit("applyAccountMerge", merged);
          }
          rememberAddresses(merged.addresses);
          return true;
        }
        return false;
      }
      return true;
    });
  },
  async openWallet(
    { commit, dispatch },
    { name, pass }: { name: string; pass: string }
  ) {
    const walletRecord = await db.wallets.get({ name });
    if (!walletRecord) {
      dispatch("toast/openError", "Wrong password", {
        root: true,
      });
      return;
    }
    const encryptedData = walletRecord.data;
    try {
      const decryptedData = await decryptWalletData(encryptedData, pass);
      const json = JSON.parse(decryptedData);
      await commit("setPrivateAccounts", json.privateAccounts);
      rememberAddresses(this.state.wallet.privateAccounts.map((a) => a.addr));
      await commit("lastPayTo", json.lastPayTo);
      await commit("lastActiveAccount", json.lastActiveAccount);
      await commit("setWC", json.wc);
      await commit("setIsOpen", { name, pass });

      markWalletUsed(name);

      if (isLegacyEncryptedData(encryptedData)) {
        // Transparently upgrade wallets encrypted with the legacy
        // CryptoJS passphrase scheme (single-round-MD5 KDF, audit finding
        // AW-2026-002) to the PBKDF2 + AES-GCM format.
        walletRecord.data = await encryptWalletData(decryptedData, pass);
        if (walletRecord.id !== undefined) {
          await db.wallets.update(walletRecord.id, walletRecord);
        }
      }
    } catch (error) {
      dispatch("toast/openError", "Wrong password", {
        root: true,
      });
      console.error("wrong password", error);
      return;
    }

    return true;
  },
  async checkPassword({ dispatch }, { pass }: { pass: string }) {
    const name = await dispatch("getName");
    const walletRecord = await db.wallets.get({ name });
    if (!walletRecord) {
      return false;
    }
    const encryptedData = walletRecord.data;
    try {
      const decryptedData = await decryptWalletData(encryptedData, pass);
      const json = JSON.parse(decryptedData);
      return !!json;
    } catch {
      return false;
    }
  },
  async createWallet(
    { dispatch, commit },
    { name, pass }: { name: string; pass: string }
  ) {
    if (!name) {
      dispatch("toast/openError", "Plase set wallet name", {
        root: true,
      });
      return false;
    }
    if (rejectWeakPassword(dispatch, pass)) return false;
    const existingWallets = await db.wallets.toArray();
    if (existingWallets.some((wallet) => wallet.name === name)) {
      dispatch("toast/openError", "Wallet with the same name already exists", {
        root: true,
      });
      return false;
    }
    // A new wallet starts empty and never inherits anything from the open one: its keys,
    // WalletConnect store, last pay-to address and wrapped password stay out of the new record
    // (AW-2026-061).
    const data = serializePersistedWallet({
      privateAccounts: [],
      lastPayTo: "",
      lastActiveAccount: "",
      wc: {},
    });
    const dataencoded = await encryptWalletData(data, pass);

    try {
      await db.wallets.add({ name, data: dataencoded });
    } catch (error: unknown) {
      const stack = (error as Error).stack;
      dispatch("toast/openError", "Error: " + (stack || toErrorMessage(error)), {
        root: true,
      });
      return false;
    }
    // Only now, with the new record written, close the previously open wallet.
    if (this.state.wallet.isOpen) {
      await dispatch("logout");
    }
    await commit("setIsOpen", { name, pass });
    await dispatch("saveWallet");
    markWalletUsed(name);
    return true;
  },
  async getWallets() {
    if (!localStorage.getItem("rs1"))
      localStorage.setItem(
        "rs1",
        cryptoRandomString({ length: 30, type: "alphanumeric" })
      );
    if (!localStorage.getItem("rs2"))
      localStorage.setItem(
        "rs2",
        cryptoRandomString({ length: 30, type: "alphanumeric" })
      );
    //db.wallets.clear();
    //db.wallets.drop();
    // An IndexedDB failure (blocked/closed connection, quota, corrupted profile) is NOT "no wallet
    // exists": returning [] sent the user to "create new wallet" as if the wallet had been wiped.
    // Retry once on a fresh connection, then let the caller show the error.
    try {
      return (await db.wallets.toArray()).map((wallet) => wallet.name);
    } catch (firstError) {
      console.error("reading wallets failed, retrying", firstError);
      if (!db.isOpen()) {
        // A blocked open (an old tab holding an upgrade lock) never settles: fail instead of hanging.
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            db.open(),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(firstError), 5000);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      return (await db.wallets.toArray()).map((wallet) => wallet.name);
    }
  },
  async backupWallet({ dispatch }) {
    try {
      const name = this.state.wallet.name;
      if (!name) {
        dispatch("toast/openError", "Wallet name not found", {
          root: true,
        });
        return;
      }
      const walletRecord = await db.wallets.get({ name });
      if (!walletRecord) {
        dispatch("toast/openError", "Wallet backup not found", {
          root: true,
        });
        return;
      }
      return btoa(walletRecord.data);
    } catch (error) {
      dispatch("toast/openError", "Error occurred: " + toErrorMessage(error), {
        root: true,
      });
      console.error("error", error);
    }
  },
  // Irreversible: the wallet password must be entered again (AW-2026-108); an unlocked session
  // alone (e.g. an unattended device) is not enough to delete every key.
  async destroyWallet(
    { commit, dispatch },
    { pass }: { pass: string },
  ): Promise<boolean> {
    const name = this.state.wallet.name;
    if (!name) {
      dispatch("toast/openError", "Wallet name not found", {
        root: true,
      });
      return false;
    }
    // The caller reports a wrong password (localized); nothing is touched in that case.
    if (!pass || !(await dispatch("checkPassword", { pass }))) {
      return false;
    }
    {
      const walletRecord = await db.wallets.get({ name });
      if (walletRecord?.id !== undefined) {
        await db.wallets.delete(walletRecord.id);
      }
      // A deliberately destroyed wallet must not later be reported as "deleted by the browser".
      if (localStorage.getItem("lastUsedWallet") === name) {
        localStorage.removeItem("lastUsedWallet");
      }
      try {
        if ((await db.wallets.count()) === 0) clearHadWalletMarker();
      } catch (err) {
        // Unknown whether other wallets remain; a missed notice beats a false "wallet deleted" alarm.
        console.error("Could not read the remaining wallets", err);
        clearHadWalletMarker();
      }
      nextWalletSession();
      clearDerivedKeys();
      commit("signer/ledgerPendingReset", null, { root: true });
      commit("signer/clearSignedCache", null, { root: true });
      // The live WalletConnect v1 connections of the destroyed wallet (AW-2026-137).
      try {
        wc.clear();
      } catch (err) {
        console.error("Failed to clear WalletConnect v1 state", err);
      }
      // Its saved ones too: they are found by wallet name, which a new wallet may reuse.
      try {
        await db.wc.where({ name }).delete();
      } catch (err) {
        console.error("Failed to delete the WalletConnect v1 sessions", err);
      }
      try {
        await dispatch("direct/reset", null, { root: true });
      } catch (err) {
        console.error("Failed to reset direct module state", err);
      }
      // Logins signed for the router etc. must not outlive the open wallet.
      commit("arc14/reset", null, { root: true });
      try {
        await dispatch("wc/reset", null, { root: true });
        await dispatch("liquid/reset", null, { root: true });
      } catch (err) {
        console.error("Failed to reset wc module state", err);
      }
      try {
        await dispatch("wcClient/reset", null, { root: true });
      } catch (err) {
        console.error("Failed to reset wcClient module state", err);
      }
      endWalletSession();
      commit("logout");
      clearDerivedKeys();
      commit("signer/clearSignedCache", null, { root: true });
    }
    return true;
  },
  async importWallet(
    { dispatch },
    { name, data }: { name: string; data: string }
  ) {
    if (!name) {
      dispatch("toast/openError", "Wallet name not found", {
        root: true,
      });
      return;
    }
    if (!data) {
      dispatch("toast/openError", "Wallet data not found", {
        root: true,
      });
      return;
    }
    const checked = validateWalletBlob(data);
    if (!checked.ok) {
      dispatch(
        "toast/openError",
        checked.reason === "too_large"
          ? "Wallet file is too large"
          : "File is not an AWallet backup",
        { root: true }
      );
      return;
    }
    const walletRecord = await db.wallets.get({ name });
    if (walletRecord) {
      dispatch("toast/openError", "Wallet with the same name already exists", {
        root: true,
      });
      return;
    }
    await db.wallets.add({ name, data: checked.data });
    markWalletUsed(name);
    // The imported wallet becomes the last used one, so an already-unlocked wallet must not stay
    // open behind it: the user is sent to unlock the wallet they just imported (AW-2026-078).
    // The record is stored by now, so a failing logout must not make the import look failed.
    if (this.state.wallet.isOpen) {
      try {
        await dispatch("logout");
      } catch (err) {
        console.error("Failed to log out after wallet import", err);
      }
    }
    return true;
  },
  encrypt: async (store: WalletActionContext, { data }: { data: string }) => {
    const encryptedPass = store.state.pass;
    const rs1 = getRequiredLocalStorage("rs1");
    const decryptedData = await CryptoJS.AES.decrypt(encryptedPass, rs1);

    const pass = decryptedData.toString(CryptoJS.enc.Utf8);
    return encryptWalletData(data, pass);
  },
  decrypt: async (store: WalletActionContext, { data }: { data: string }) => {
    const encryptedPass = store.state.pass;
    const rs1 = getRequiredLocalStorage("rs1");
    const decryptedData = await CryptoJS.AES.decrypt(encryptedPass, rs1);

    const pass = decryptedData.toString(CryptoJS.enc.Utf8);
    // decryptWalletData transparently handles both the new PBKDF2+AES-GCM
    // format and legacy CryptoJS-encrypted values.
    return decryptWalletData(data, pass);
  },
  getName: (store: WalletActionContext) => {
    return store.state.name;
  },
  async wcGetKeys() {
    return Object.keys(this.state.wallet.wc);
  },
  async wcGetEntries() {
    return Object.entries(this.state.wallet.wc).map(parseEntry);
  },
  async wcGetItem(_context, { key }: { key: string }) {
    const item = this.state.wallet.wc[key];
    if (!item) {
      return undefined;
    }
    return safeJsonParse(item);
  },
  async wcSetItem(
    { dispatch, commit },
    { key, value }: { key: string; value: unknown }
  ) {
    await commit("wcSetItem", { key, value });
    await dispatch("saveWallet");
  },
  /**
   * Latest value of a wc item as persisted in IndexedDB. Another tab or popup (e.g. the Biatec
   * Direct popup) may have changed it since this tab unlocked the wallet.
   */
  async wcGetItemFresh(_context, { key }: { key: string }) {
    const pass = CryptoJS.AES.decrypt(
      this.state.wallet.pass,
      getRequiredLocalStorage("rs1")
    ).toString(CryptoJS.enc.Utf8);
    const record = await db.wallets.get({ name: this.state.wallet.name });
    if (!pass || !record) return undefined;
    const json = JSON.parse(await decryptWalletData(record.data, pass));
    const item = json.wc?.[key];
    return item ? safeJsonParse(item) : undefined;
  },
  /**
   * Atomic read-modify-write of ONE wc item against the persisted record, without re-saving this
   * tab's in-memory accounts: `update` receives the persisted value and returns the new one, and
   * the whole read-decrypt-update-encrypt-write runs inside the cross-tab write lock. Used for
   * state shared between tabs, so a stale tab cannot overwrite another tab's changes (accounts,
   * other wc items, a concurrent update of the same item).
   */
  async wcUpdateItemFresh(
    { commit },
    {
      key,
      update,
    }: {
      key: string;
      // unknown: the item is an arbitrary JSON value owned by the calling module, which
      // validates it (e.g. parseStoredDirectSessions).
      update: (current: unknown) => unknown;
    }
  ) {
    const session = currentWalletSession();
    const next = await withWalletWriteLock(async () => {
      assertSameWalletSession(session);
      // Read inside the lock: a password change that ran just before us has re-keyed state.pass.
      const pass = CryptoJS.AES.decrypt(
        this.state.wallet.pass,
        getRequiredLocalStorage("rs1")
      ).toString(CryptoJS.enc.Utf8);
      const record = await db.wallets.get({ name: this.state.wallet.name });
      if (!pass || !record || record.id === undefined) {
        throw new Error("Wallet record not found");
      }
      const decrypted = await decryptWalletData(record.data, pass);
      if (!decrypted) throw new Error("Could not read the wallet record");
      const json = JSON.parse(decrypted);
      const stored = json.wc?.[key];
      const updated = update(stored ? safeJsonParse(stored) : undefined);
      json.wc = { ...(json.wc ?? {}), [key]: safeJsonStringify(updated) };
      const encoded = await encryptWalletData(
        JSON.stringify(json),
        pass,
        record.data
      );
      if (!encoded) throw new Error("Failed to encrypt wallet data");
      record.data = encoded;
      await db.wallets.update(record.id, record);
      return updated;
    });
    // Stored, but the wallet was closed meanwhile: not into the next one's store (AW-2026-131).
    if (session === currentWalletSession()) commit("wcSetItem", { key, value: next });
    return next;
  },
  async wcRemoveItem({ dispatch, commit }, { key }: { key: string }) {
    await commit("wcRemoveItem", { key });
    await dispatch("saveWallet");
  },
};

const actions = actionHandlers as ActionTree<WalletState, RootState>;

export default {
  namespaced: true,
  state,
  mutations,
  actions,
};
