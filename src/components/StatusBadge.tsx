import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Radius, FontSize} from '../theme';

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

export default function StatusBadge({status, size = 'md'}: Props) {
  // Semantic colors per the dashboard design review:
  //   green  = completed / verified
  //   blue   = in progress
  //   amber  = awaiting user action
  //   red    = dispute / failed
  //   gray   = archived / cancelled
  const getConfig = (s: string) => {
    switch (s) {
      case 'Pending':
      case 'AwaitingFunding':
        return {bg: Colors.warningLight, text: Colors.warning};
      case 'Funded':
      case 'InProgress':
        return {bg: Colors.infoLight, text: Colors.info};
      case 'Delivered':
        // Delivered = item arrived, buyer must confirm/release — awaiting user action
        return {bg: Colors.warningLight, text: Colors.warning};
      case 'Released':
      case 'Completed':
      case 'Verified':
      case 'Resolved':
        return {bg: Colors.successLight, text: Colors.success};
      case 'Disputed':
        return {bg: Colors.dangerLight, text: Colors.danger};
      case 'Cancelled':
      case 'Rejected':
      case 'Dismissed':
      case 'Refunded':
        return {bg: 'rgba(122,139,168,0.12)', text: Colors.dark.textMuted};
      case 'Open':
      case 'UnderReview':
        return {bg: Colors.warningLight, text: Colors.warning};
      default:
        return {bg: Colors.accentLight, text: Colors.dark.textSecondary};
    }
  };

  const config = getConfig(status);
  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        {backgroundColor: config.bg},
        isSmall && styles.small,
      ]}>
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
  },
  small: {paddingVertical: 2, paddingHorizontal: 8, minHeight: 20},
  text: {fontSize: FontSize.xs, fontWeight: '700', letterSpacing: 0.2},
  smallText: {fontSize: 11},
});
