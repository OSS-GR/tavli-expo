/**
 * The 3D board try-out is for phones only: on the web this file stands in
 * for `Board3DScreen.tsx`, so three.js stays out of the web build (its first
 * screen must stay under 4 MB, `web:smoke`).
 */
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

export function Board3DScreen() {
  const { t } = useTranslation();
  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: true, title: t('dev.board3d.title') }} />
      <Text style={styles.text}>{t('dev.board3d.phonesOnly')}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: theme.colors.background,
  },
  text: { color: theme.colors.text, fontSize: 17 },
}));
