import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ErrorBoundary from '../components/ErrorBoundary';
import type { AccountStackParamList } from './tabStackParamLists';
import AccountHomeScreen from '../screens/account/AccountHomeScreen';
import AppPreferencesScreen from '../screens/account/AppPreferencesScreen';
import PrivacyDataScreen from '../screens/account/PrivacyDataScreen';
import HelpSupportScreen from '../screens/account/HelpSupportScreen';
import AboutRveelScreen from '../screens/account/AboutRveelScreen';

const Stack = createNativeStackNavigator<AccountStackParamList>();

function withBoundary(Screen: React.ComponentType<any>) {
  return function Bound(props: any) {
    return (
      <ErrorBoundary>
        <Screen {...props} />
      </ErrorBoundary>
    );
  };
}

/**
 * Account tab stack (mounted as tab route name "Settings" for deep-link compatibility).
 * Intentionally omits auth, paywall, and DeveloperSettings routes.
 */
export default function AccountStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="AccountHome" component={withBoundary(AccountHomeScreen)} />
      <Stack.Screen name="AppPreferences" component={withBoundary(AppPreferencesScreen)} />
      <Stack.Screen name="PrivacyData" component={withBoundary(PrivacyDataScreen)} />
      <Stack.Screen name="HelpSupport" component={withBoundary(HelpSupportScreen)} />
      <Stack.Screen name="AboutRveel" component={withBoundary(AboutRveelScreen)} />
    </Stack.Navigator>
  );
}
