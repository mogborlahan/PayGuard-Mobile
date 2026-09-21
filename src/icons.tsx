import React from 'react';
import {StyleProp, ViewStyle} from 'react-native';
import Svg, {Path, Circle, Line, Polyline, Polygon, Rect} from 'react-native-svg';
import {useTheme} from './context/ThemeContext';

type IconProps = {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

function createIcon(children: React.ReactNode, viewBox = '0 0 24 24') {
  return ({size = 24, color, style}: IconProps) => {
    const {colors} = useTheme();
    const stroke = color ?? colors.text;
    return (
    <Svg width={size} height={size} viewBox={viewBox} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={style}>
      {children}
    </Svg>
    );
  };
}

export const Icons = {
  Dashboard: createIcon(<><Rect x="3" y="3" width="7" height="7" rx="1" /><Rect x="14" y="3" width="7" height="7" rx="1" /><Rect x="3" y="14" width="7" height="7" rx="1" /><Rect x="14" y="14" width="7" height="7" rx="1" /></>),
  Wallet: createIcon(<><Rect x="1" y="4" width="22" height="16" rx="2" /><Circle cx="16" cy="12" r="2" /><Line x1="1" y1="10" x2="23" y2="10" /></>),
  Transactions: createIcon(<><Path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><Polyline points="14 2 14 8 20 8" /><Line x1="16" y1="13" x2="8" y2="13" /><Line x1="16" y1="17" x2="8" y2="17" /></>),
  KYC: createIcon(<><Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></>),
  Disputes: createIcon(<><Path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" /><Path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" /><Path d="M7 21h10" /><Path d="M12 3v18" /><Path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" /></>),
  Notifications: createIcon(<><Path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" /><Path d="M13.73 21a2 2 0 01-3.46 0" /></>),
  PaymentLinks: createIcon(<><Path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" /><Path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" /></>),
  Profile: createIcon(<><Path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><Circle cx="12" cy="7" r="4" /></>),
  Logout: createIcon(<><Path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><Polyline points="16 17 21 12 16 7" /><Line x1="21" y1="12" x2="9" y2="12" /></>),
  Search: createIcon(<><Circle cx="11" cy="11" r="8" /><Line x1="21" y1="21" x2="16.65" y2="16.65" /></>),
  PlusCircle: createIcon(<><Circle cx="12" cy="12" r="10" /><Line x1="12" y1="8" x2="12" y2="16" /><Line x1="8" y1="12" x2="16" y2="12" /></>),
  DollarSign: createIcon(<><Line x1="12" y1="1" x2="12" y2="23" /><Path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" /></>),
  Naira: createIcon(<><Line x1="6" y1="3" x2="6" y2="21" /><Line x1="18" y1="3" x2="18" y2="21" /><Line x1="12" y1="3" x2="12" y2="21" /><Path d="M6 3l12 18" /></>),
  Refresh: createIcon(<><Polyline points="23 4 23 10 17 10" /><Path d="M20.49 15a9 9 0 11-2.12-9.36L23 10" /></>),
  Send: createIcon(<><Line x1="22" y1="2" x2="11" y2="13" /><Polygon points="22 2 15 22 11 13 2 9 22 2" /></>),
  Eye: createIcon(<><Path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><Circle cx="12" cy="12" r="3" /></>),
  EyeOff: createIcon(<><Path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" /><Line x1="1" y1="1" x2="23" y2="23" /></>),
  CheckCircle: createIcon(<><Path d="M22 11.08V12a10 10 0 11-5.93-9.14" /><Polyline points="22 4 12 14.01 9 11.01" /></>),
  XCircle: createIcon(<><Circle cx="12" cy="12" r="10" /><Line x1="15" y1="9" x2="9" y2="15" /><Line x1="9" y1="9" x2="15" y2="15" /></>),
  Shield: createIcon(<><Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></>),
  Flag: createIcon(<><Path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><Line x1="4" y1="22" x2="4" y2="15" /></>),
  Lock: createIcon(<><Rect x="3" y="11" width="18" height="11" rx="2" /><Path d="M7 11V7a5 5 0 0110 0v4" /></>),
  Upload: createIcon(<><Path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><Polyline points="17 8 12 3 7 8" /><Line x1="12" y1="3" x2="12" y2="15" /></>),
  Users: createIcon(<><Path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><Circle cx="9" cy="7" r="4" /><Path d="M23 21v-2a4 4 0 00-3-3.87" /><Path d="M16 3.13a4 4 0 010 7.75" /></>),
  TrendingUp: createIcon(<><Polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><Polyline points="17 6 23 6 23 12" /></>),
  TrendingDown: createIcon(<><Polyline points="23 18 13.5 8.5 8.5 13.5 1 6" /><Polyline points="17 18 23 18 23 12" /></>),
  AlertTriangle: createIcon(<><Path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><Line x1="12" y1="9" x2="12" y2="13" /><Line x1="12" y1="17" x2="12.01" y2="17" /></>),
  Clock: createIcon(<><Circle cx="12" cy="12" r="10" /><Polyline points="12 6 12 12 16 14" /></>),
  ArrowLeft: createIcon(<><Line x1="19" y1="12" x2="5" y2="12" /><Polyline points="12 19 5 12 12 5" /></>),
  Copy: createIcon(<><Rect x="9" y="9" width="13" height="13" rx="2" /><Path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></>),
  Mail: createIcon(<><Path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><Polyline points="22,6 12,13 2,6" /></>),
  Phone: createIcon(<><Path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z" /></>),
  Check: createIcon(<><Polyline points="20 6 9 17 4 12" /></>),
  X: createIcon(<><Line x1="18" y1="6" x2="6" y2="18" /><Line x1="6" y1="6" x2="18" y2="18" /></>),
  ChevronRight: createIcon(<><Polyline points="9 18 15 12 9 6" /></>),
  ChevronDown: createIcon(<><Polyline points="6 9 12 15 18 9" /></>),
  Info: createIcon(<><Circle cx="12" cy="12" r="10" /><Line x1="12" y1="16" x2="12" y2="12" /><Line x1="12" y1="8" x2="12.01" y2="8" /></>),
  Menu: createIcon(<><Line x1="3" y1="6" x2="21" y2="6" /><Line x1="3" y1="12" x2="21" y2="12" /><Line x1="3" y1="18" x2="21" y2="18" /></>),
  MoreHorizontal: createIcon(<><Circle cx="5" cy="12" r="1" /><Circle cx="12" cy="12" r="1" /><Circle cx="19" cy="12" r="1" /></>),
  Share: createIcon(<><Circle cx="18" cy="5" r="3" /><Circle cx="6" cy="12" r="3" /><Circle cx="18" cy="19" r="3" /><Line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><Line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></>),
  // Error sign — the octagon-with-bang that reads as "something went wrong" without a legend: it is
  // both the road sign and the browser failure page. Replaces the fractured package/box the error
  // notice used, which had no obvious connection to a failed action. The dot of the "!" is a real
  // path rather than a zero-length Line, which renders inconsistently across Android and iOS.
  ErrorOctagon: createIcon(<><Polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86" /><Line x1="12" y1="7" x2="12" y2="13.5" /><Path d="M12 16.4v.2" /></>),
};

export type IconName = keyof typeof Icons;
