# Changelog

All notable changes to the PayGuard mobile app are documented in this file.

## [0.0.5] - 2026-09-02

### Added
- **Dispatch Code card (seller):** new inline card in Details & Delivery (before Timeline) replaces the old DTMF form. Shows a loading spinner while the IVR call is placed to the rider, includes a "Re-send dispatch call" button for missed calls, and auto-confirms dispatch on successful code verification. Pulsing border animation draws attention.
- **Delivery Code card (buyer):** new inline card mirroring the Dispatch Code card. Shows expected code hint, 6-digit input, Verify Code + Cancel buttons, and "Re-send rider code" link. After verification, a "Package Received" card appears to complete delivery.
- **Expected code hint:** both Dispatch Code and Delivery Code cards display the expected PIN so the user knows what to expect from the counterparty.
- **Disabled button styling:** `btnPrimaryDisabled` style (opacity 0.4) provides clear visual feedback when Verify Code buttons are disabled (fewer than 6 digits entered).
- **Exact seller payout calculation:** backend now stores `DeliveryFee`, `SellerFeeBps`, and `EscrowAmount` on each transaction; frontend uses the exact formula `(EscrowAmount × (1 - SellerFeeBps/10000)) + DeliveryFee` instead of approximations.

### Changed
- **Active escrow value:** all screens (mobile + web) now display the exact seller payout instead of the buyer's total payment.
- **Transaction amounts:** dashboard rows, transaction table, detail modal, and timeline all show seller payout for seller-view and buyer total for buyer-view.
- **Transaction detail:** Dispatch Code and Delivery Code cards moved from Actions section to inside Details & Delivery (before Timeline) for better visibility.

## [0.0.4] - 2026-09-02

### Added
- **Escrow analytics cards:** seller dashboard now shows Total Links, Active, Conversion Rate, and Volume stat cards.
- **Buyer delivery CTA:** "Rider Arrived" button on dashboard active transactions for buyer InTransit escrows.

### Changed
- **Quick actions compact:** reduced tile size with centered text and smaller icons for a tighter layout.
- **Seller quick actions:** removed "New Escrow" tile; seller now shows 3 tiles (Transactions, Trust Profile, Generate Link/KYC) at 30% width.
- **Active escrow value:** now displays seller payout (amount minus 1% platform fee) instead of total escrow amount.
- **Trust Profile modal:** converted to bottom-sheet with handle, clear CTA button, and improved card design.

## [0.0.3] - 2026-09-01

### Added
- **Auth-expired ("zombie session") signaling:** the API client now exposes `onAuthExpired(...)` and fires it whenever a 401 is unrecoverable (no refresh token, refresh rejected, or refresh itself failed) after `SecureStorage.clearAll()`; `AuthContext` subscribes and forces a real logout so the user returns to login instead of staying in a "logged in but every request 401s" state.
- **Validation-problem error parsing:** `getErrorMessage` / `parseApiError` now flatten ASP.NET `ValidationProblemDetails` (`errors` dict) into readable `Field: message` text.
- **KYC gating helpers:** `src/utils/kyc.ts` + `KycGate` component with unit tests; Dashboard screen gated on KYC status.
- **LAN auto-detection:** `utils/network.ts` discovers the device's own LAN IP via the `RTCPeerConnection` ICE trick (with a static fallback list and `EXPO_PUBLIC_API_BASE_URL` override) and deduplicates candidate API URLs.

### Changed
- `AuthContext` `login`/`logout` wrapped in `useCallback` (stable refs); `SignalRContext` dependency arrays tightened; `ToastContext` value memoized; SignalR service got a `connecting` guard and hardened `dispose()`.
- `KycScreen` surfaces `getErrorMessage(err)` for the bank-account 400 instead of a raw backend message.
- `AcceptanceContractScreen` and related screens use a direct consent call with diagnostic logging.
- **KYC validation messages → bottom-anchored notice modal:** the remaining native `Alert.alert` toasts on `KycScreen` (BVN/bank consent, 11/10-digit length checks, BVN and bank API errors) now render through the reusable bottom sheet as `error` notices, completing the earlier `babe20e` toast→modal conversion.

## [0.0.2] - 2026-08-02

### Changed
- **Dashboard — Active Transactions card:** each row now shows the **item name on the first line**, with the counterparty name and transaction date below it (matching the Purchases list hierarchy).

## [0.0.1] - Initial release

- Initial mobile app scaffold with authentication, dashboard, escrow, transactions, payment links, KYC, and trust-score flows.
