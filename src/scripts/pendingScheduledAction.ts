/**
 * The scheduled payment being created survives the trip to the signing page in localStorage. It
 * is resumed only on the network and for the account it was started with (AW-2026-137): resuming
 * it elsewhere would ask another account to sign for a schedule it does not own.
 */
interface ActionOwner {
  env: string;
  owner: string;
}

export function serializePendingAction<T extends object>(
  state: T,
  env: string,
  account: string,
): string {
  const stored: T & ActionOwner = { ...state, env, owner: account };
  return JSON.stringify(stored);
}

/** The stored action, or `undefined` when there is none or it belongs to something else. */
export function readPendingAction<T extends object>(
  stored: string | null,
  env: string,
  account: string,
): Partial<T> | undefined {
  if (!stored) return undefined;
  const action = JSON.parse(stored) as (Partial<T> & Partial<ActionOwner>) | null;
  if (!action || action.env !== env || action.owner !== account) return undefined;
  return action;
}
