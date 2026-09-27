/**
 * GENERATED FILE -- DO NOT EDIT.
 *
 * Produced by scripts/generate-status-tone-tables.mjs from config/delivery-status-tones.json.
 * Edit the source and re-run:  node scripts/generate-status-tone-tables.mjs
 * A test fails if this file and the source disagree.
 *
 * PayGuard.Mobile — background, text and icon per status.
 */

import {IconName} from '../icons';

/**
 * Mobile pairs every status with an icon as well as a colour, so a status is never
 * communicated by colour alone. `bg` and `text` are theme token *names*; StatusBadge
 * resolves them against the active theme, which is what makes them work in dark mode.
 */
export type StatusTone = {bg: string; text: string; icon: IconName};

export const DELIVERY_STATUS_TONES: Record<string, StatusTone> = {
  'Created': {bg: 'muted', text: 'textMuted', icon: 'Info' as IconName},
  'Pending': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'Rejected': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'AwaitingFunding': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'Funded': {bg: 'infoLight', text: 'info', icon: 'Lock' as IconName},
  'InProgress': {bg: 'infoLight', text: 'info', icon: 'Send' as IconName},
  'Delivered': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'Disputed': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'UnderReview': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'Released': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'Refunded': {bg: 'muted', text: 'textMuted', icon: 'Refresh' as IconName},
  'Cancelled': {bg: 'muted', text: 'textMuted', icon: 'XCircle' as IconName},
  'PayoutInitiated': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'PayoutSettled': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'PayoutFailed': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'Open': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'Resolved': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'Dismissed': {bg: 'muted', text: 'textMuted', icon: 'XCircle' as IconName},
  'Escalated': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'Finalized': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'AwaitingDispatch': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'DispatchSubmitted': {bg: 'infoLight', text: 'info', icon: 'Send' as IconName},
  'DeliveryConfirmed': {bg: 'successLight', text: 'success', icon: 'CheckCircle' as IconName},
  'DeliveryOverdue': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'DeliveryDisputed': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'DispatchPinIssued': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'DispatchCallInProgress': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'DispatchConfirmed': {bg: 'infoLight', text: 'info', icon: 'Send' as IconName},
  'DispatchLocked': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'InTransit': {bg: 'infoLight', text: 'info', icon: 'Send' as IconName},
  'DeliveryCallInProgress': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'DeliveryLocked': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'RiderArrived': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'ReturnRequired': {bg: 'warningLight', text: 'warning', icon: 'Clock' as IconName},
  'ReturnDispatchSubmitted': {bg: 'infoLight', text: 'info', icon: 'Send' as IconName},
  'ReturnReceiptConfirmed': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'ReturnOverdue': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'ReturnEscalated': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
  'Dispatched': {bg: 'infoLight', text: 'info', icon: 'Send' as IconName},
  'Completed': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'Verified': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'Active': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'Used': {bg: 'successLight', text: 'success', icon: 'Check' as IconName},
  'Expired': {bg: 'muted', text: 'textMuted', icon: 'XCircle' as IconName},
  'Revoked': {bg: 'muted', text: 'textMuted', icon: 'XCircle' as IconName},
  'NotSubmitted': {bg: 'muted', text: 'textMuted', icon: 'Info' as IconName},
  'Incomplete': {bg: 'dangerLight', text: 'danger', icon: 'AlertTriangle' as IconName},
};

/** Unknown statuses render neutral rather than unstyled. */
export function statusToneFor(status: string | null | undefined): StatusTone {
  return (status && DELIVERY_STATUS_TONES[status]) || {
    bg: 'accentLight',
    text: 'textSecondary',
    icon: 'Info' as IconName,
  };
}
