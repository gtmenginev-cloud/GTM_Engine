'use client';
import { createBrowserClient } from '@supabase/ssr';
import { supabasePublishableKey, supabaseUrl } from './public-env';

export function createClient() {
  return createBrowserClient(supabaseUrl, supabasePublishableKey);
}
