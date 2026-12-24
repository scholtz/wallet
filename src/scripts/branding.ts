const BIATEC_DOMAIN = "biatec.io";

export const AWALLET_LOGO = "/img/logo.svg";
// Official v2 color badge, see https://www.biatec.io/branding
export const BIATEC_WALLET_LOGO = "/img/wallet-v2-color.svg";
// The retired v1 path. The file is gone, but it selects the v2 badge: runtime
// configs (k8s/stable-biatec/config.json) keep naming it as their LOGO, because
// older bundles (cached by a service worker, or a rollback) know only this value.
const BIATEC_WALLET_LOGO_V1 = "/img/biatec-wallet.svg";

// Same static build is deployed to K8S, GitHub Pages and Vercel — the
// wallet is white-labeled per domain at runtime rather than per build.
export function isBiatecDomain(
  hostname: string = typeof window !== "undefined"
    ? window.location.hostname
    : ""
): boolean {
  return hostname === BIATEC_DOMAIN || hostname.endsWith(`.${BIATEC_DOMAIN}`);
}

export function getWalletBrandName(): string {
  return isBiatecDomain() ? "Biatec Wallet" : "AWallet";
}

// No protocol, matching the existing WalletConnect metadata `url` convention.
export function getWalletBrandUrl(): string {
  return isBiatecDomain() ? "www.biatec.io" : "www.a-wallet.net";
}

export function getWalletLogo(): string {
  return isBiatecDomain() ? BIATEC_WALLET_LOGO : AWALLET_LOGO;
}

export function isBiatecLogo(logo: string): boolean {
  return logo === BIATEC_WALLET_LOGO || logo === BIATEC_WALLET_LOGO_V1;
}
