import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Radius, FontSize, type ThemeTokens} from '../theme';
import {useTheme} from '../context/ThemeContext';
import {Icons, IconName} from '../icons';

interface Props {
  /**
   * Raw status key ('AwaitingFunding'). Optional because API payloads can
   * occasionally omit the field (e.g. a status-less delivery/return record) —
   * the badge must never crash on a missing value, or it blanks the whole
   * screen.
   */
  status?: string | null;
  size?: 'sm' | 'md';
}

// Humanized labels — raw status keys ('AwaitingFunding') become readable
// ('Awaiting Funding'). Unknown statuses fall back to the raw value, and a
// missing/empty status renders a neutral 'Unknown' chip instead of crashing.
function humanize(status: string | null | undefined): string {
  if (!status) return 'Unknown';
  return status
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, c => c.toUpperCase());
}

// Semantic status colors + icon pairing per the dashboard design review:
//   green  = completed / verified   (Check)
//   blue   = in progress           (Send / Lock)
//   amber  = awaiting user action  (Clock)
//   red    = dispute / failed      (AlertTriangle / XCircle)
//   gray   = archived / cancelled  (XCircle)
// The icon dot pairs with color so statuses never rely on color alone.
type StatusConfig = {bg: string; text: string; icon: IconName};

const getConfig = (s: string | null | undefined, colors: ThemeTokens): StatusConfig => {
  switch (s) {
    case 'Pending':
    case 'AwaitingFunding':
      return {bg: Colors.warningLight, text: Colors.warning, icon: 'Clock'};
    case 'Funded':
      // Funds secured in escrow — locked up
      return {bg: Colors.infoLight, text: Colors.info, icon: 'Lock'};
    case 'InProgress':
    case 'Dispatched':
      // Item dispatched / in transit (Dispatched is the backend displayStatus
      // headline for any funded/in-progress txn with an active delivery record)
      return {bg: Colors.infoLight, text: Colors.info, icon: 'Send'};
    case 'DispatchPinIssued':
    case 'DispatchCallInProgress':
    case 'DeliveryCallInProgress':
    case 'RiderArrived':
      // IVR delivery sub-states — awaiting the rider/code step
      return {bg: Colors.warningLight, text: Colors.warning, icon: 'Clock'};
    case 'InTransit':
    case 'DispatchConfirmed':
      // Rider picked up / on the way
      return {bg: Colors.infoLight, text: Colors.info, icon: 'Send'};
    case 'DeliveryConfirmed':
      // Code verified — awaiting the buyer's "Package Received" tap
      return {bg: Colors.successLight, text: Colors.success, icon: 'CheckCircle'};
    case 'DispatchLocked':
    case 'DeliveryLocked':
    case 'DeliveryOverdue':
      // Delivery problems — needs attention
      return {bg: Colors.dangerLight, text: Colors.danger, icon: 'AlertTriangle'};
    case 'Delivered':
      // Delivered = item arrived, buyer must confirm/release — awaiting user action,
      // so it pairs Clock (amber) rather than a checkmark which reads as "completed".
      return {bg: Colors.warningLight, text: Colors.warning, icon: 'Clock'};
    case 'Released':
    case 'Completed':
    case 'Verified':
    case 'Resolved':
      return {bg: Colors.successLight, text: Colors.success, icon: 'Check'};
    case 'Disputed':
      return {bg: Colors.dangerLight, text: Colors.danger, icon: 'AlertTriangle'};
    case 'Cancelled':
    case 'Rejected':
    case 'Dismissed':
    case 'Refunded':
      return {bg: 'rgba(122,139,168,0.12)', text: colors.textMuted, icon: 'XCircle'};
    case 'Open':
    case 'UnderReview':
      return {bg: Colors.warningLight, text: Colors.warning, icon: 'Clock'};
    default:
      return {bg: Colors.accentLight, text: colors.textSecondary, icon: 'Info'};
  }
};

export default function StatusBadge({status, size = 'md'}: Props) {
  const {colors} = useTheme();
  const config = getConfig(status, colors);
  const isSmall = size === 'sm';
  const Icon = Icons[config.icon];

  return (
    <View
      accessible
      accessibilityLabel={`Status: ${humanize(status)}`}
      style={[
        styles.badge,
        {backgroundColor: config.bg},
        isSmall && styles.small,
      ]}>
      <Icon size={isSmall ? 10 : 12} color={config.text} />
      <Text
        style={[
          styles.text,
          {color: config.text},
          isSmall && styles.smallText,
        ]}>
        {humanize(status)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: Radius.pill,
    paddingVertical: 3,
    paddingHorizontal: 10,
    alignSelf: 'flex-start',
    minHeight: 22,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  small: {paddingVertical: 2, paddingHorizontal: 8, minHeight: 20, gap: 4},
  text: {fontSize: FontSize.xs, fontWeight: '700', letterSpacing: 0.2},
  smallText: {fontSize: FontSize.xs2},
});
