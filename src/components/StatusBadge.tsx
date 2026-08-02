import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Radius, FontSize} from '../theme';
import {Icons, IconName} from '../icons';

interface Props {
  status: string;
  size?: 'sm' | 'md';
}

// Humanized labels — raw status keys ('AwaitingFunding') become readable
// ('Awaiting Funding'). Unknown statuses fall back to the raw value.
function humanize(status: string): string {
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

const getConfig = (s: string): StatusConfig => {
  switch (s) {
    case 'Pending':
    case 'AwaitingFunding':
      return {bg: Colors.warningLight, text: Colors.warning, icon: 'Clock'};
    case 'Funded':
      // Funds secured in escrow — locked up
      return {bg: Colors.infoLight, text: Colors.info, icon: 'Lock'};
    case 'InProgress':
      // Item dispatched / in transit
      return {bg: Colors.infoLight, text: Colors.info, icon: 'Send'};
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
      return {bg: 'rgba(122,139,168,0.12)', text: Colors.dark.textMuted, icon: 'XCircle'};
    case 'Open':
    case 'UnderReview':
      return {bg: Colors.warningLight, text: Colors.warning, icon: 'Clock'};
    default:
      return {bg: Colors.accentLight, text: Colors.dark.textSecondary, icon: 'Info'};
  }
};

export default function StatusBadge({status, size = 'md'}: Props) {
  const config = getConfig(status);
  const isSmall = size === 'sm';
  const Icon = Icons[config.icon];

  return (
    <View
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
  smallText: {fontSize: 11},
});
