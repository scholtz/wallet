import { watch } from "vue";
import { useRouter } from "vue-router";
import { useStore } from "@/store";

/**
 * For pages that show or ask for a secret (a recovery phrase, a password confirmation): leaves the
 * page when the wallet locks. A page otherwise stays mounted behind the unlock form, and whoever
 * unlocks a wallet next would see what it held (AW-2026-137).
 */
export function useLeaveOnLock(): void {
  const store = useStore();
  const router = useRouter();
  watch(
    () => store.state.wallet.isOpen,
    (isOpen) => {
      if (!isOpen) void router.replace({ name: "Accounts" });
    },
  );
}
