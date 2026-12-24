import Dexie, { type Table } from "dexie";

export interface WalletRecord {
  id?: number;
  name: string;
  data: string;
}

/** A saved WalletConnect v1 connection (src/shared/wc.ts); `data` is encrypted like the wallet. */
export interface WcRecord {
  id: string;
  /** Name of the wallet it belongs to. */
  name: string;
  addr: string;
  data: string;
}

class AWalletDb extends Dexie {
  wallets!: Table<WalletRecord, number>;
  wc!: Table<WcRecord, string>;

  constructor() {
    super("AWallet");
    this.version(6).stores({
      wallets: "++id,name",
      wc: "&id,name",
    });
  }
}

const db = new AWalletDb();

export default db;
