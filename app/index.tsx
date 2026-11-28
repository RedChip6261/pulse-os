/**
 * Pulse OS v7 - Entry Point
 * Redirects to tabs.
 */

import { useRouter } from 'expo-router';
import { useEffect } from 'react';

export default function Index() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/(tabs)/home');
  }, [router]);
  return null;
}