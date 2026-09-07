import React from 'react';
import {ActivityIndicator, View, StyleSheet} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {useAuth} from '../context/AuthContext';
import {RootStackParamList} from '../types';
import {ConnectivityBanner} from '../components/ConnectivityBanner';
import LockdownBanner from '../components/LockdownBanner';
import AuthStack from './AuthStack';
import MainTabs from './MainTabs';
import AdminBlockedScreen from '../screens/auth/AdminBlockedScreen';
import {Colors, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

const RootStack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  const {isLoggedIn, isLoading, isBlockedAsAdmin} = useAuth();
  const styles = useThemedStyles(makeStyles);

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </View>
    );
  }

  if (isBlockedAsAdmin) {
    return (
      <View style={styles.root}>
        <ConnectivityBanner />
        <LockdownBanner />
        <AdminBlockedScreen />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ConnectivityBanner />
      <LockdownBanner />
      <NavigationContainer>
        <RootStack.Navigator screenOptions={{headerShown: false}}>
          {isLoggedIn ? (
            <RootStack.Screen name="Main" component={MainTabs} />
          ) : (
            <RootStack.Screen name="Auth" component={AuthStack} />
          )}
        </RootStack.Navigator>
      </NavigationContainer>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bg,
  },
});
