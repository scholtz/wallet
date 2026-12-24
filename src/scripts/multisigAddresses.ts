/**
 * Reads the list of multisig participants a user typed or pasted, one address per line
 * (AW-2026-137). A line that is not an address is reported, never silently dropped: the multisig
 * address depends on every participant, so a missing one gives a different account.
 */
export interface MultisigAddressList {
  addresses: string[];
  /** Non-empty lines that are not a valid address, as typed. */
  invalid: string[];
  /** Addresses listed more than once: one key then counts as several signatures. */
  duplicates: string[];
}

export function parseMultisigAddresses(
  text: string,
  isValidAddress: (address: string) => boolean,
): MultisigAddressList {
  const addresses: string[] = [];
  const invalid: string[] = [];
  const duplicates = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const address = line.trim();
    if (!address) continue;
    if (!isValidAddress(address)) {
      invalid.push(address);
      continue;
    }
    if (addresses.includes(address)) duplicates.add(address);
    addresses.push(address);
  }
  return { addresses, invalid, duplicates: Array.from(duplicates) };
}
