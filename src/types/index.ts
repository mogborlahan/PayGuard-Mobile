//  Auth 
export type UserRole = 'Buyer' | 'Seller';

export interface UserInfo {
  userId: string;
  email: string;
  firstName: string;
  lastName?: string;
  phone?: string;
  username?: string;
  kycStatus?: string;
  kycEscrowId?: string;
  // Credential/authorization rotation counter — one escrow identity per user (spec §2.1).
  credentialVersion?: number;
  trustScore?: number;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  createdAt?: string;
  roles?: string[];
  activeRole?: UserRole;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  username?: string;
  activeRole?: UserRole;
  deviceId?: string;
}

export interface RegisterStep1Request {
  nin: string;
  deviceId?: string;
  consentToNinVerification?: boolean;
  contractVersion?: string;
}

export interface ConsentContractSection {
  heading: string;
  body: string;
}

export interface ConsentContractResponse {
  title: string;
  version: string;
  effectiveDate: string;
  faceMatchMinimumPercent: number;
  sections: ConsentContractSection[];
}

export interface RegisterStep2SetEmail {
  registrationToken: string;
  email: string;
}

export interface RegisterStep3VerifyEmail {
  email: string;
  otp: string;
}

export interface RegisterStep4SetPhone {
  registrationToken: string;
  phone: string;
}

export interface RegisterStep5VerifyPhone {
  phone: string;
  otp: string;
}

export interface RegisterStep6SetupCredentials {
  registrationToken: string;
  username: string;
  password: string;
}

export interface RegisterResponse {
  registrationToken: string;
  firstName?: string;
  lastName?: string;
  photoUrl?: string;
}

export interface SwitchRoleResponse {
  accessToken: string;
  refreshToken: string;
  activeRole: UserRole;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  email: string;
  // Wire key is `resetCode` (matches the backend DTO) — sending `code` 400s.
  resetCode: string;
  newPassword: string;
}

export interface StepUpInitiateResponse {
  stepUpToken: string;
  sentTo: string;
  channel: string;
}

export interface StepUpVerifyRequest {
  stepUpToken: string;
  otp: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

//  Escrow / Transactions 
export interface TransactionResult {
  id: string;
  reference: string;
  status: string;
  displayStatus?: string;
  amount: number;
  currency: string;
  description?: string;
  timelineDays?: number;
  createdAt: string;
  fundedAt?: string;
  deliveredAt?: string;
  releasedAt?: string;
  buyerId?: string;
  sellerId?: string;
  buyerName?: string;
  sellerName?: string;
  buyerPhone?: string;
  sellerPhone?: string;
  buyerTrustScore?: number;
  sellerTrustScore?: number;
  riderName?: string;
  riderPhone?: string;
  deliveryFee?: number;
  sellerFeeBps?: number;
  escrowAmount?: number;
  // Server-computed capability flags — clients never hardcode status lists.
  isTerminal?: boolean;
  canCancel?: boolean;
  canDispute?: boolean;
  canFund?: boolean;
  canRelease?: boolean;
  canDispatch?: boolean;
}

export interface TransactionEvent {
  id: string;
  fromStatus: string;
  toStatus: string;
  actorId: string;
  reason?: string;
  createdAt: string;
  triggeredBy?: string;
}

export interface TransactionDetail extends TransactionResult {
  buyerId: string;
  sellerId: string;
  cancelledAt?: string;
  refundedAt?: string;
  disputeId?: string;
  payoutTransferRef?: string;
  payoutSettledAt?: string;
  payoutFailedReason?: string;
  events: TransactionEvent[];
  // Enriched fields from backend
  sellerName?: string;
  sellerPhone?: string;
  buyerName?: string;
  buyerPhone?: string;
  sellerTrustScore?: number;
  buyerTrustScore?: number;
}

export interface CreateTransactionRequest {
  sellerId: string;
  amount: number;
  currency: string;
  description?: string;
  timelineDays?: number;
}

export interface CancelTransactionRequest {
  reason: string;
}

export interface ReleaseFundsRequest {
  settlementReference?: string;
}

//  KYC 
export interface KycDocument {
  id: string;
  userId: string;
  documentType: string;
  fileUrl: string;
  status: string;
  uploadedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  notes?: string;
  expiresAt?: string;
}

export interface KycStatus {
  status: string;
}

//  Disputes 
export interface DisputeResult {
  id: string;
  transactionId: string;
  status: string;
  reason: string;
  openedBy: string;
  createdAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
  resolution?: string;
  adminNotes?: string;
  evidence: DisputeEvidence[];
  messages: DisputeMessage[];
  appealed?: boolean;
  escalated?: boolean;
  appealDeadline?: string;
  evidenceDeadline?: string;
}

export interface DisputeEvidence {
  id: string;
  uploadedBy: string;
  fileUrl: string;
  description?: string;
  uploadedAt: string;
  fileHash?: string;
}

export interface DisputeMessage {
  id: string;
  senderId: string;
  message: string;
  isAdminMessage: boolean;
  createdAt: string;
  flagged?: boolean;
  flaggedReason?: string | null;
}

//  Notifications 
export interface NotificationResult {
  id: string;
  type: string;
  channel: string;
  recipient: string;
  subject: string;
  body: string;
  isSent: boolean;
  sentAt?: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface NotificationPreference {
  eventType: string;
  channel: string;
  isEnabled: boolean;
}

export interface DigestItem {
  eventType: string;
  count: number;
  label: string;
}

export interface NotificationDigest {
  totalUnread: number;
  byEventType: DigestItem[];
}

// ── Return ────────────────────────────────────────────────────────────

export interface ReturnRecordResult {
  id: string;
  transactionId: string;
  status: string;
  faultParty?: string;
  costResponsibility?: string;
  returnDeadline?: string;
  riderOrBusName?: string;
  riderOrBusPhone?: string;
  pickupStationName?: string;
  handoffPhotoUrl?: string;
  dispatchedAt?: string;
  confirmedAt?: string;
  sellerDisputedCondition?: boolean;
  createdAt: string;
}

export interface SubmitReturnDispatchRequest {
  riderOrBusName: string;
  riderOrBusPhone: string;
  pickupStationName?: string;
  handoffPhotoUrl: string;
  handoffPhotoTakenAt?: string;
}

// ── Delivery / Dispatch ────────────────────────────────────────────────

export interface SubmitDispatchRequest {
  dispatchType: string;        // "InformalRider" | "FormalCourier" | "BusPark"
  riderOrBusName?: string;
  riderOrBusPhone?: string;
  pickupStationName?: string;
  pickupStationAddress?: string;
  formalCourierName?: string;
  formalCourierTrackingCode?: string;
  formalCourierDeliveryType?: string;
  formalCourierDropOffLocation?: string;
  handoffPhotoUrl?: string;
  handoffPhotoTakenAt?: string;
  informalAcknowledged?: boolean;
  warningDisplayed?: boolean;
}

/**
 * The seller's own half of the 12-digit split, returned when the dispatch form opens (DEC-5).
 *
 * There is deliberately no buyer half on this type: the seller is asked to photograph their own
 * six digits, and the buyer half is shown to the buyer alone.
 */
export interface DispatchFormCodeResult {
  sellerPin: string;
  reissued: boolean;
  expiresAt: string;
  message: string;
}

export interface DeliveryRecordDetailResult {
  id: string;
  transactionId: string;
  status: string;
  dispatchType: string;
  riderOrBusName: string;
  riderOrBusPhone: string;
  pickupStationName?: string;
  pickupStationAddress?: string;
  formalCourierName?: string;
  formalCourierTrackingCode?: string;
  formalCourierDeliveryType?: string;
  handoffPhotoUrl?: string;
  handoffPhotoTakenAt?: string;
  dispatchedAt: string;
  confirmedAt?: string;
  stillWaitingPingCount: number;
  lastStillWaitingPing?: string;
  pinAttemptCount: number;
  flaggedForReview: boolean;
  flaggedReviewReason?: string;
  createdAt: string;
  sellerPin?: string;
  buyerPin?: string;
  dispatchAttemptCount: number;
  deliveryAttemptCount: number;
  dispatchCallSid?: string;
  deliveryCallSid?: string;
  lockedReason?: string;
  reissueCount: number;
  hasReissueAvailable: boolean;
  warningDisplayed: boolean;
  warningDisplayedAt?: string;
  informalAcknowledged: boolean;
  informalAcknowledgedAt?: string;
  latestDispatchCallOutcome?: string;
  latestDispatchCallAt?: string;
  beforeOpeningPhotoUrl?: string;
  beforeOpeningPhotoUploadedAt?: string;
  afterOpeningPhotoUrl?: string;
  afterOpeningPhotoUploadedAt?: string;
  inspectionNoticeAgreed: boolean;
  inspectionNoticeAgreedAt?: string;
}

// ── Payment Receipt ──────────────────────────────────────────────────

export interface PaymentReceiptResult {
  paymentId: string;
  transactionId: string;
  userId: string;
  amount: number;
  currency: string;
  status: string;
  paystackReference?: string;
  paidAt?: string;
  receiptReference: string;
  generatedAt: string;
  platformFee?: number;
  netAmount?: number;
}

//  Payment Links 
export interface PaymentLinkResult {
  id: string;
  description: string;
  detailedDescription: string;
  category: string;
  quantity: number;
  unitPrice: number;
  escrowAmount: number;
  totalPrice: number;
  sellerFee: number;
  sellerPayout: number;
  buyerFee: number;
  deliveryFee: number;
  sellerFeeBps: number;
  inspectionWindowHours: number;
  currency: string;
  status: string;
  shareUrl: string;
  viewCount: number;
  createdAt: string;
  expiresAt: string;
  buyerUserId?: string;
  transactionId?: string;
  paidAt?: string;
  imageUrls?: string[];
  // Explicit link classification (spec §5.3)
  linkType?: 'Directed' | 'Open';
  authorizationVersion?: number;
  // Enriched seller profile (from GET /payment-links/{token})
  sellerName?: string;
  sellerUsername?: string;
  sellerPhone?: string;
  sellerTrustScore?: number;
  // §27.11/T-1: anti-phishing guidance returned on directed-link creation.
  creationNotice?: string | null;
  // §27.11/T-1: wrong-recipient access attempts on a DIRECTED link (seller list only).
  mismatchAttemptCount?: number;
}

//  Delegations (EscrowID §9–§16, self-serve surface G-2)
export type DelegationScopeFlag =
  | 'CreateEscrow'
  | 'CreateEscrowLink'
  | 'UseReputation'
  | 'SpecificTransaction'
  | 'SpecificCounterparty';

export interface DelegationResult {
  id: string;
  delegatorUserId: string;
  delegateUserId: string;
  purpose: string;
  scope: number | string;
  allowRedelegation: boolean;
  authorizationVersion: number;
  status: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string | null;
  parentDelegationId?: string | null;
  delegateUsername?: string | null;
  delegateDisplayName?: string | null;
}

export interface CreateDelegationRequest {
  delegatePublicId: string;
  purpose: string;
  scope: number;
  expiresAt?: string | null;
  allowRedelegation?: boolean;
  parentDelegationId?: string | null;
}

export interface PaymentResult {
  id: string;
  transactionId: string;
  userId: string;
  amount: number;
  currency: string;
  status: string;
  paystackReference?: string;
  paystackAuthorizationUrl?: string;
  paystackAccessCode?: string;
  paidAt?: string;
  failureReason?: string;
}

export interface VirtualAccountResult {
  id: string;
  userId: string;
  customerCode?: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  bankSlug: string;
  isActive: boolean;
  assignedAt: string;
  deactivatedAt?: string;
}

export interface PaymentLinkAnalytics {
  totalLinks: number;
  activeLinks: number;
  usedLinks: number;
  expiredLinks: number;
  totalViews: number;
  totalConversions: number;
  conversionRate: number;
  totalVolume: number;
  totalFees: number;
}

export interface CreatePaymentLinkRequest {
  description: string;
  detailedDescription: string;
  category: string;
  quantity: number;
  unitPrice: number;
  currency: string;
  expiresAt?: string;
  inspectionWindowHours: number;
  // "Directed" (default) locks to buyerPublicId; "Open" allows any verified buyer to claim.
  linkType?: 'Directed' | 'Open';
  buyerPublicId?: string;
  deliveryFee?: number;
  imageUrls?: string[];
}

export interface FeePreview {
  escrowAmount: number;
  buyerFee: number;
  totalPrice: number;
  sellerFee: number;
  sellerPayout: number;
  totalFee: number;
  currency: string;
}

//  Navigation 
export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
};

export type AuthStackParamList = {
  Login: {returnUrl?: string} | undefined;
  AcceptanceContract: undefined;
  Register: {contractAccepted?: boolean; startFresh?: boolean; contractVersion?: string} | undefined;
  ForgotPassword: undefined;
  ResetPassword: {email: string} | undefined;
  ServerSettings: undefined;
  NotFound: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Transactions: undefined;
  Disputes: undefined;
  More: undefined;
};

export type HomeStackParamList = {
  Dashboard: undefined;
};

export interface PaymentParams {
  transactionId: string;
  reference: string;
  amount: number;
  total: number;
  buyerFee: number;
  deliveryFee: number;
  currency: string;
  description: string;
  sellerName?: string;
  sellerTrustScore?: number;
  token: string;
}

export type TxnStackParamList = {
  TransactionsList: undefined;
  TransactionDetail: {id: string};
  Payment: PaymentParams;
};

export type DisputeStackParamList = {
  DisputesList: undefined;
  DisputeDetail: {id: string};
};

export type MoreStackParamList = {
  MoreMenu: undefined;
  PaymentLinks: undefined;
  Payment: PaymentParams;
  CreatePaymentLink: undefined;
  Delegations: undefined;
  Kyc: undefined;
  Notifications: undefined;
  Settings: undefined;
  Profile: undefined;
  TrustScore: undefined;
  MockFlow: undefined;
  About: undefined;
  NotFound: undefined;
};

// ── Trust Score ────────────────────────────────────────────────────────

export interface TrustScoreFactor {
  type: string;       // "KYC", "DISPUTE", "COMPLETION_RATE", "VOLUME", "HISTORY"
  direction: string;  // "POSITIVE", "NEGATIVE", "NEUTRAL"
  label: string;      // Human-readable description
}

export interface TrustScoreChange {
  date: string;
  label: string;
  direction: string;   // "UP" or "DOWN"
  appealable: boolean;
  eventId: string;
}

export interface TrustScoreSelfViewResponse {
  experienceLevel: string;      // "New", "Developing", "Experienced", "Veteran"
  experienceLabel: string;       // "New User", "Developing", "Experienced", "Veteran"
  standingTier: string;          // "Poor", "Fair", "Good", "Strong", "Excellent"
  standingLabel: string;         // "Poor Standing", "Fair Standing", etc.
  trend: string;                 // "Improving", "Stable", "Declining"
  totalCompletedTransactions: number;
  factors: TrustScoreFactor[];
  recentChanges: TrustScoreChange[];
  appealAvailable: boolean;
}

export interface TrustScoreBadgeResponse {
  experienceLevel: string;
  standingTier: string;
  verified: boolean;
  completedTransactions: number;
}

//  API Error 
export interface ApiError {
  message: string;
  statusCode?: number;
  errors?: Record<string, string[]>;
}
