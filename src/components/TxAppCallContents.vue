<template>
  <!-- Everything an application call carries. The recipient and amount of an ARC-200 transfer exist
       only in the arguments, so a review that names just the application hides what is signed
       (AW-2026-125). -->
  <div data-testid="sign-app-contents">
    <DirectAppCard
      v-if="review && isLifecycle(review)"
      :summary="review"
      :compare-deployed="compareDeployed"
      class="mb-3"
    />
    <!-- The application is looked up on the selected network: for a transaction of another one that
         would describe an unrelated contract with the same id. -->
    <Arc56CallDetails
      v-if="!otherNetwork"
      :app-index="BigInt(txn.applicationCall?.appIndex ?? 0)"
      :txn="txn"
      :current-index="currentIndex"
      :group-transactions="groupTransactions"
    />
    <div v-if="contents.args.length" class="field grid">
      <label class="col-12 mb-2 md:col-2 md:mb-0 font-bold">{{ $t("connect.app_args") }}</label>
      <ol class="col-12 md:col-10 m-0 pl-5" data-testid="sign-app-args">
        <li v-for="(arg, index) in contents.args" :key="index" class="mb-2">
          <div v-if="arg.address">
            <AlgorandAddress :address="arg.address" />
          </div>
          <div v-if="arg.text">{{ arg.text }}</div>
          <div v-if="arg.uint">{{ arg.uint }}</div>
          <code class="break-all">{{ arg.hex ? `0x${arg.hex}` : "-" }}</code>
        </li>
      </ol>
    </div>
    <div v-if="contents.accounts.length" class="field grid">
      <label class="col-12 mb-2 md:col-2 md:mb-0 font-bold">
        {{ $t("connect.app_accounts") }}
      </label>
      <ol class="col-12 md:col-10 m-0 pl-5" data-testid="sign-app-accounts">
        <li v-for="(account, index) in contents.accounts" :key="index">
          <AlgorandAddress :address="account" />
        </li>
      </ol>
    </div>
    <div v-if="contents.assets.length" class="field grid">
      <label class="col-12 mb-2 md:col-2 md:mb-0 font-bold">{{ $t("connect.app_assets") }}</label>
      <div class="col-12 md:col-10" data-testid="sign-app-assets">
        {{ contents.assets.join(", ") }}
      </div>
    </div>
    <div v-if="contents.apps.length" class="field grid">
      <label class="col-12 mb-2 md:col-2 md:mb-0 font-bold">{{ $t("connect.app_apps") }}</label>
      <div class="col-12 md:col-10" data-testid="sign-app-apps">
        {{ contents.apps.join(", ") }}
      </div>
    </div>
    <div v-if="contents.boxes.length" class="field grid">
      <label class="col-12 mb-2 md:col-2 md:mb-0 font-bold">{{ $t("connect.boxes") }}</label>
      <ol class="col-12 md:col-10 m-0 pl-5" data-testid="sign-app-boxes">
        <li v-for="(box, index) in contents.boxes" :key="index">
          {{ $t("connect.app") }}: {{ box.app }}, {{ $t("connect.name") }}:
          <code class="break-all">0x{{ box.name }}</code>
        </li>
      </ol>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import algosdk from "algosdk";
import AlgorandAddress from "./AlgorandAddress.vue";
import Arc56CallDetails from "./Arc56CallDetails.vue";
import DirectAppCard from "./DirectAppCard.vue";
import { useStore } from "@/store";
import { checkTxGenesis, isBlockingGenesisCheck } from "@/scripts/dappRequestChecks";
import { describeApplicationCall, isLifecycle } from "@/scripts/direct/appCall";
import { describeAppContents } from "@/scripts/txReview";

const props = withDefaults(
  defineProps<{
    txn: algosdk.Transaction;
    currentIndex?: number;
    groupTransactions?: { index: number; type: string }[];
  }>(),
  { currentIndex: 0, groupTransactions: undefined },
);
const store = useStore();

const contents = computed(() => describeAppContents(props.txn, algosdk.encodeAddress));
const review = computed(() => describeApplicationCall(props.txn));
const genesisCheck = computed(() => checkTxGenesis(props.txn, store.state.config.env));
// A missing or different network name alone is a warning: such a transaction can be signed here, so
// its details must be shown.
const otherNetwork = computed(() => isBlockingGenesisCheck(genesisCheck.value));
// A program can only be compared with the deployed one on the network the wallet's node serves;
// a hand-configured node can serve any chain.
const compareDeployed = computed(
  () => store.state.config.env !== "custom" && genesisCheck.value === "ok",
);
</script>
