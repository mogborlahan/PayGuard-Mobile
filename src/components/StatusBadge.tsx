import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Radius, FontSize, Spacing} from '../theme';

interface Props {
  status: string;
  size?: 'sm' | 'md';
}

export default function StatusBadge({status, size = 'md'}: Props) {
  const getConfig = (s: string) => {
    switch (s) {
      case 'Pending':
      case 'AwaitingFunding':
        return {bg: Colors.warningLight, text: Colors.warning};
      case 'Funded':
      case 'InProgress':
        return {bg: Colors.accentLight, text: Colors.accent};
      case 'Delivered':
        return {bg: Colors.escrowLight, text: Colors.escrow};
      case 'Released':
      case 'Completed':
      case 'Verified':
        return {bg: Colors.successLight, text: Colors.success};
      case 'Cancelled':
      case 'Rejected':
      case 'Dismissed':
        return {bg: Colors.dangerLight, text: Colors.danger};
      case 'Open':
      case 'UnderReview':
        return {bg: Colors.warningLight, text: Colors.warning};
      case 'Resolved':
        return {bg: Colors.successLight, text: Colors.success};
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
        {status}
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
  },
  small: {paddingVertical: 2, paddingHorizontal: 8},
  text: {fontSize: FontSize.xs, fontWeight: '700', letterSpacing: 0.2},
  smallText: {fontSize: 11},
});
