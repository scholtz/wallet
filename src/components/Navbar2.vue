<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useStore } from "vuex";
const { t, locale } = useI18n();
import { PrimeIcons } from "@primevue/core/api";
import type { MenuItem } from "primevue/menuitem";
import { RootState } from "@/store";
import {
  AWALLET_LOGO,
  BIATEC_WALLET_LOGO,
  isBiatecLogo,
} from "@/scripts/branding";
const store = useStore<RootState>();

const isDark = computed(() => store.state.config.theme === "dark");
const toggleTheme = () => {
  store.dispatch("config/setTheme", isDark.value ? "light" : "dark");
};

const switchNetwork = (env: string) => {
  store.dispatch("config/setEnv", { env });
};

const networkMenuItems = () => [
  {
    label: "Algorand",
    icon: "pi pi-bolt",
    class: store.state.config.env === "mainnet-v1.0" ? "font-bold" : undefined,
    command: () => switchNetwork("mainnet-v1.0"),
  },
  {
    label: "Voi",
    icon: "pi pi-bolt",
    class: store.state.config.env === "voimain-v1.0" ? "font-bold" : undefined,
    command: () => switchNetwork("voimain-v1.0"),
  },
  {
    label: "Aramid",
    icon: "pi pi-bolt",
    class:
      store.state.config.env === "aramidmain-v1.0" ? "font-bold" : undefined,
    command: () => switchNetwork("aramidmain-v1.0"),
  },
  {
    separator: true,
  },
];

const items = computed<MenuItem[]>(() => {
  void locale.value;
  if (store.state.wallet.isOpen) {
    const menu: MenuItem[] = [];
    menu.push({
      label: t("navbar.wallet"),
      icon: PrimeIcons.HOME,
      items: [
        {
          label: t("navbar.list_accounts"),
          icon: PrimeIcons.SERVER,
          route: "/accounts",
        },
        {
          label: t("navbar.assets_overview"),
          icon: "pi pi-wallet",
          route: "/assets-overview",
        },
        {
          label: t("navbar.new_account"),
          icon: PrimeIcons.PLUS,
          items: [
            {
              label: t("newacc.overview"),
              icon: PrimeIcons.QUESTION,
              route: "/new-account",
            },
            {
              separator: true,
            },
            {
              label: t("newacc.hd_wallet_account"),
              icon: "pi pi-sitemap",
              route: "/new-account/hd-wallet",
            },
            {
              label: t("newacc.create_basic"),
              icon: "pi pi-book",
              route: "/new-account/ed25519",
            },
            {
              label: t("newacc.falcon_account"),
              icon: PrimeIcons.SHIELD,
              route: "/new-account/falcon-1024",
            },
            {
              label: t("newacc.ledger_account"),
              icon: PrimeIcons.LOCK,
              route: "/new-account/ledger",
            },
            {
              label: t("newacc.wc_account"),
              icon: "pi pi-arrows-h",
              route: "/new-account/wc",
            },
            {
              label: t("newacc.twofa_account"),
              icon: PrimeIcons.MOBILE,
              route: "/new-account/2fa",
            },
            {
              label: t("newacc.email_pass_account"),
              icon: PrimeIcons.AT,
              route: "/new-account/email-password",
            },
            {
              label: t("newacc.create_vanity"),
              icon: PrimeIcons.FAST_FORWARD,
              route: "/new-account/vanity",
            },
            {
              label: t("newacc.create_multisign_account"),
              icon: PrimeIcons.BUILDING,
              route: "/new-account/multisig",
            },
            {
              label: t("newacc.watch_account"),
              icon: PrimeIcons.EYE,
              route: "/new-account/watch",
            },
            {
              separator: true,
            },
            {
              label: t("newacc.import_account"),
              icon: PrimeIcons.DOWNLOAD,
              route: "/new-account/import-ed25519",
            },
            {
              label: t("newacc.shamir_account"),
              icon: PrimeIcons.CODE,
              route: "/new-account/shamir",
            },
          ],
        },
        {
          separator: true,
        },
        {
          label: t("navbar.logout"),
          icon: "pi pi-times",

          command: async () => {
            await store.dispatch("wallet/logout");
          },
        },
      ],
    });
    if (store.state.wallet.lastActiveAccount) {
      menu.push({
        label: store.state.wallet.lastActiveAccountName,
        icon: "pi pi-star",
        items: [
          {
            label: "Overview",
            icon: PrimeIcons.LIST,
            route: "/account/" + store.state.wallet.lastActiveAccount,
          },
          {
            separator: true,
          },
          {
            label: t("acc_overview.pay"),
            icon: "pi pi-send",
            route: "/accounts/pay/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.scheduled_payment"),
            icon: "pi pi-replay",
            route:
              "/accounts/scheduled-payment/" +
              store.state.wallet.lastActiveAccount,
          },
          {
            label: t("navbar.swap"),
            icon: "pi pi-money-bill",
            route: "/swap/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.rekey"),
            icon: "pi pi-shield",
            route: "/accounts/rekey/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.asset_optin"),
            icon: "pi pi-plus",
            route: "/account/optin/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.asset_optinArc200"),
            icon: "pi pi-plus",
            route:
              "/account/optinArc200/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.receive_payment"),
            icon: "pi pi-clone",
            route: "/receive-payment/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.payment_gateway"),
            icon: "pi pi-credit-card",
            route: "/payment-gateway/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.connect"),
            icon: "pi pi-arrows-h",
            route: "/account/connect/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.export"),
            icon: "pi pi-upload",
            route: "/account/export/" + store.state.wallet.lastActiveAccount,
          },
          ...(store.state.wallet.privateAccounts.find(
            (a) => a.addr === store.state.wallet.lastActiveAccount,
          )?.type === "hd"
            ? [
                {
                  label: t("acc_overview.generate_next_hd"),
                  icon: "pi pi-sitemap",
                  route:
                    "/account/hd-next/" + store.state.wallet.lastActiveAccount,
                },
              ]
            : []),
          {
            label: "ARC14",
            icon: "pi pi-unlock",
            route: "/arc14/" + store.state.wallet.lastActiveAccount,
          },
          {
            separator: true,
          },
          {
            label: t("navbar.asset_manager"),
            icon: "pi pi-box",
            items: [
              {
                label: t("navbar.asset_manage"),
                icon: "pi pi-sliders-h",
                route: "/asset",
              },
              {
                label: t("navbar.asset_create"),
                icon: "pi pi-plus",
                route: "/asset/create",
              },
            ],
          },
          {
            separator: true,
          },
          {
            label: "Hide/Unhide account",
            icon: "pi pi-eye",
            route: "/account/" + store.state.wallet.lastActiveAccount,
          },
          {
            label: t("acc_overview.delete"),
            icon: "pi pi-trash",
            route: "/account/" + store.state.wallet.lastActiveAccount,
          },
        ],
      });
    }
    if (store.state.config.multiaccountOps) {
      menu.push({
        label: "Multiaccount ops",
        icon: "pi pi-globe",
        items: [
          {
            label: t("govtoolsmenu.gen"),
            icon: "pi pi-plus",
            route: "/multiaccount/gen",
          },
          {
            label: t("govtoolsmenu.distribute"),
            icon: "pi pi-send",
            route: "/multiaccount/distribute",
          },
          {
            label: t("govtoolsmenu.optin"),
            icon: "pi pi-table",
            route: "/multiaccount/optin",
          },
          {
            label: t("govtoolsmenu.pay"),
            icon: "pi pi-tag",
            route: "/multiaccount/pay",
          },
        ],
      });
    }
    if (store.state.wallet.lastActiveAccount) {
      menu.push({
        label: t("acc_overview.connect"),
        icon: "pi pi-bolt",
        route: "/account/connect/" + store.state.wallet.lastActiveAccount,
        badge: store.state.wc.requests.length,
      });
    }
    menu.push({
      label: store.state.config.envName,
      icon: "pi pi-cog",

      items: [
        ...networkMenuItems(),
        {
          label: t("navbar.settings"),
          icon: "pi pi-cog",
          route: "/settings",
        },
        {
          label: t("navbar.help"),
          icon: "pi pi-question-circle",
          items: [
            {
              label: t("navbar.faq"),
              route: "/faq",
            },
            {
              label: t("navbar.changelog"),
              route: "/changelog",
            },
            {
              label: t("navbar.privacy_policy"),
              route: "/privacy-policy",
            },
          ],
        },
        {
          label: "GitHub",
          icon: "pi pi-github",
          url: "https://github.com/scholtz/wallet/",
          target: "_blank",
        },
      ],
    });
    return menu;
  } else {
    return [
      {
        label: t("navbar.wallet"),
        icon: "pi pi-home",
        items: [
          {
            label: t("login.new_wallet"),
            icon: "pi pi-plus",
            route: "/new-wallet",
          },
          {
            label: t("login.open_wallet"),
            icon: "pi pi-shield",
            route: "/accounts",
          },
          {
            label: t("navbar.recover_wallet"),
            icon: "pi pi-download",
            route: "/import-wallet",
          },
        ],
      },
      // {
      //   label: t("merchant.make_payment"),
      //   icon: "pi pi-credit-card",
      //   route: "/payment-gateway",
      // },
      {
        label: t("navbar.faq"),
        icon: "pi pi-question-circle",
        route: "/faq",
      },
      {
        label: t("navbar.changelog"),
        icon: "pi pi-book",
        route: "/changelog",
      },
      {
        label: t("navbar.privacy_policy"),
        icon: "pi pi-shield",
        route: "/privacy-policy",
      },
      {
        label: store.state.config.envName,
        icon: "pi pi-cog",
        items: [
          ...networkMenuItems(),
          {
            label: t("navbar.settings"),
            icon: "pi pi-cog",
            route: "/settings",
          },
          {
            label: "GitHub",
            icon: "pi pi-github",
            url: "https://github.com/scholtz/wallet/",
            target: "_blank",
          },
        ],
      },
    ];
  }
});
</script>

<template>
  <div class="card">
    <Menubar :model="items" class="my-2">
      <template #start>
        <RouterLink to="/">
          <svg
            v-if="store.state.config.LOGO === AWALLET_LOGO"
            data-testid="awallet-logo"
            width="110"
            height="20"
            viewBox="0 0 550 113.4"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            class="h-2rem"
          >
            <polygon
              style="
                font-style: normal;
                font-weight: normal;
                font-size: 117.333px;
                line-height: 1.25;
                font-family: sans-serif;
                letter-spacing: -12px;
                fill: var(--primary-color);
                fill-opacity: 1;
                stroke: none;
              "
              points="36,85 52.4,56.7 68.7,28.3 71.4,23.8 72.6,28.3 77.6,47 72,56.7 55.6,85 39.3,113.4 58.9,113.4 75.3,85 83.8,70.3 87.8,85 95.4,113.4 113,113.4 105.4,85 97.8,56.7 95.8,49.4 108,28.3 90.2,28.3 89.6,26.2 83.4,3 82.6,0 65.5,0 65.1,0.6 49.1,28.3 32.7,56.7 16.4,85 0,113.4 19.6,113.4 "
              id="polygon4"
              transform="translate(16.546299)"
            />
            <text
              xml:space="preserve"
              style="
                font-style: normal;
                font-weight: normal;
                font-size: 117.333px;
                line-height: 1.25;
                font-family: sans-serif;
                letter-spacing: -12px;
                fill: var(--primary-color);
                fill-opacity: 1;
                stroke: none;
              "
              x="116.05807"
              y="113.625"
              id="text15"
            >
              <tspan
                sodipodi:role="line"
                id="tspan13"
                x="116.05807"
                y="113.625"
                style="font-style: italic; font-size: 117.333px"
              >
                WALLET
              </tspan>
            </text>
          </svg>
          <img
            v-if="isBiatecLogo(store.state.config.LOGO)"
            :src="BIATEC_WALLET_LOGO"
            alt="Biatec Wallet"
            class="biatec-logo"
            data-testid="biatec-logo"
          />
        </RouterLink>
      </template>
      <template #item="{ item, props, hasSubmenu, root }">
        <RouterLink
          v-if="item.route"
          v-bind="props.action"
          :to="item.route"
          class="flex align-items-center"
        >
          <span :class="[item.icon, 'p-menubar-item-icon']" />
          <span class="p-menubar-item-label">{{ item.label }}</span>
          <Badge
            v-if="item.badge"
            :class="{ 'ml-auto': !root, 'ml-2': root }"
            :value="item.badge"
          />
          <span
            v-if="item.shortcut"
            class="ml-auto border-1 surface-border border-round surface-100 text-xs p-1"
            >{{ item.shortcut }}</span
          >
          <i
            v-if="hasSubmenu"
            class="p-menubar-submenu-icon"
            :class="root ? 'pi pi-angle-down' : 'pi pi-angle-right ml-auto'"
          ></i>
        </RouterLink>

        <a
          v-else
          v-ripple
          class="flex align-items-center"
          v-bind="props.action"
          :href="item.url"
          :target="item.target"
        >
          <span :class="[item.icon, 'p-menubar-item-icon']" />
          <span class="p-menubar-item-label">{{ item.label }}</span>
          <Badge
            v-if="item.badge"
            :class="{ 'ml-auto': !root, 'ml-2': root }"
            :value="item.badge"
          />
          <span
            v-if="item.shortcut"
            class="ml-auto border-1 surface-border border-round surface-100 text-xs p-1"
            >{{ item.shortcut }}</span
          >
          <i
            v-if="hasSubmenu"
            class="p-menubar-submenu-icon"
            :class="root ? 'pi pi-angle-down' : 'pi pi-angle-right ml-auto'"
          ></i>
        </a>
      </template>
      <template #end>
        <button
          type="button"
          class="theme-toggle"
          :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
          v-tooltip.bottom="isDark ? 'Light mode' : 'Dark mode'"
          @click="toggleTheme"
        >
          <i :class="isDark ? 'pi pi-sun' : 'pi pi-moon'"></i>
        </button>
      </template>
    </Menubar>
  </div>
</template>
<style>
.p-menubar-submenu {
  min-width: 300px;
  width: max-content;
  /* never wider than a small phone viewport (minus #app's m-2 gutters) */
  max-width: calc(100vw - 1rem);
}

.p-menubar-item-label {
  white-space: nowrap;
}

.card > .p-menubar {
  position: sticky;
  top: 0;
  z-index: 1000;
  backdrop-filter: blur(10px);
  background-color: color-mix(
    in srgb,
    var(--p-content-background) 80%,
    transparent
  );
  border-radius: var(--p-content-border-radius);
}

/* Official badge: keep its proportions, at least 120px wide (31px high). */
.biatec-logo {
  display: block;
  width: auto;
  height: 48px;
}

.theme-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  margin-left: auto;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--p-text-color);
  cursor: pointer;
  transition: background-color 0.15s;
}

.theme-toggle:hover {
  background-color: var(--p-content-hover-background);
}
</style>
