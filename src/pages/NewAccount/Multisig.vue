<script setup lang="ts">
import MainLayout from "../../layouts/Main.vue";
import { computed, onMounted, reactive } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useStore } from "vuex";
import MultiSelect from "primevue/multiselect";
import Slider from "primevue/slider";
import { RootState } from "@/store";
import { getErrorMessage } from "@/scripts/errors";
import algosdk from "algosdk";
import { parseMultisigAddresses } from "@/scripts/multisigAddresses";

const multisigaccts: string[] = [];
const state = reactive({
  addr: "",
  name: "",

  multisignum: 2,
  multisigaccts,
  lastmultisigaccts: multisigaccts,
  friendaccounts: "",
});

const reset = async () => {
  state.name = "";

  state.addr = "";

  await store.dispatch("wallet/prolong");
  router.push({ name: "Accounts" });
};

const { t } = useI18n(); // use as global scope

const store = useStore<RootState>();
const router = useRouter();

// Falcon 1024 (post-quantum) addresses cannot participate in a multisig: a
// multisig subsig slot holds an ed25519 public key, and a post-quantum
// address has no ed25519 key behind it, so it could never sign.
const msigEligibleAccounts = computed(() =>
  store.state.wallet.privateAccounts.filter((a) => a.type !== "falcon1024")
);
const participants = computed(() =>
  parseMultisigAddresses(state.friendaccounts, algosdk.isValidAddress)
);
const createMultisignClick = async () => {
  try {
    const { addresses, invalid } = participants.value;
    // Every participant decides the address of the account: never leave one out silently.
    if (invalid.length > 0) {
      await store.dispatch(
        "toast/openError",
        t("newacc.multisig_invalid_lines", { lines: invalid.join(", ") })
      );
      return;
    }
    const mparams = {
      version: 1,
      threshold: state.multisignum,
      addrs: addresses,
    };
    await store.dispatch("wallet/addMultiAccount", {
      params: mparams,
      name: state.name,
    });
    router.push({ name: "Accounts" });
  } catch (err: unknown) {
    const error = getErrorMessage(err);
    console.error("failed to create account", error, err);
    await store.dispatch("toast/openError", error);
  }
};
onMounted(async () => {
  await store.dispatch("wallet/prolong");
});

const countAccounts = () => {
  return participants.value.addresses.length;
};

const onAccountsChanged = () => {
  // on add
  for (const acct of state.multisigaccts) {
    if (state.lastmultisigaccts.indexOf(acct) < 0) {
      state.friendaccounts += acct + "\n";
    }
  }

  // on remove
  for (const acct of state.lastmultisigaccts) {
    if (state.multisigaccts.indexOf(acct) < 0) {
      state.friendaccounts = state.friendaccounts.replace(acct + "\n", "");
    }
  }

  state.lastmultisigaccts = state.multisigaccts;
};
</script>
<template>
  <MainLayout>
    <h1>{{ t("newacc.create_multisign_account") }}</h1>

    <Card>
      <template #content>
        <p>
          {{ t("newacc.multisig_help") }}
        </p>
        <div class="field grid">
          <label for="accounts" class="col-12 mb-2 md:col-2 md:mb-0">
            {{ t("newacc.select_account_from_list") }}
          </label>
          <div class="col-12 md:col-10">
            <MultiSelect
              id="accounts"
              v-model="state.multisigaccts"
              class="w-full"
              :options="msigEligibleAccounts"
              optionLabel="name"
              optionValue="addr"
              @change="onAccountsChanged"
            />
          </div>
        </div>
        <div class="field grid">
          <label
            for="accountslist"
            class="col-12 mb-2 md:col-2 md:mb-0 vertical-align-top h-full"
          >
            {{ t("newacc.add_other_accounts") }}
          </label>
          <div class="col-12 md:col-10">
            <Textarea
              id="accountslist"
              v-model="state.friendaccounts"
              class="w-full"
              style="min-height: 150px"
              :rows="10"
            />
            <Message
              v-if="participants.invalid.length > 0"
              severity="error"
              data-testid="multisig-invalid-lines"
            >
              {{
                t("newacc.multisig_invalid_lines", {
                  lines: participants.invalid.join(", "),
                })
              }}
            </Message>
            <Message
              v-if="participants.duplicates.length > 0"
              severity="warn"
              data-testid="multisig-duplicates"
            >
              {{
                t("newacc.multisig_duplicates", {
                  accounts: participants.duplicates.join(", "),
                })
              }}
            </Message>
          </div>
        </div>
        <div class="field grid">
          <label for="threshold" class="col-12 mb-2 md:col-2 md:mb-0">
            {{ t("newacc.trashold_help") }}
          </label>
          <div class="col-12 md:col-10">
            <p class="my-2">({{ state.multisignum }}/{{ countAccounts() }}):</p>

            <Slider
              inputId="customRange2Slider"
              v-model="state.multisignum"
              class="w-full"
              :min="1"
              :max="countAccounts()"
            />

            <InputNumber
              inputId="threshold"
              v-model="state.multisignum"
              class="w-full"
              :min="1"
              :max="countAccounts()"
              showButtons
            />
          </div>
        </div>

        <div class="field grid">
          <label for="name" class="col-12 mb-2 md:col-2 md:mb-0">
            {{ t("newacc.name") }}
          </label>
          <div class="col-12 md:col-10">
            <InputText id="name" v-model="state.name" class="form-control" />
          </div>
        </div>

        <div class="field grid">
          <label class="col-12 mb-2 md:col-2 md:mb-0"></label>
          <div class="col-12 md:col-10">
            <Button class="m-1" @click="createMultisignClick">
              {{ t("newacc.create_account") }}
            </Button>
            <Button severity="secondary" class="m-1" @click="reset">
              {{ t("global.go_back") }}
            </Button>
          </div>
        </div>
      </template>
    </Card>
  </MainLayout>
</template>
