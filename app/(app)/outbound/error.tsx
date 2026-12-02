'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/outbound/ws/bits';

/** Unexpected errors on any Outbound screen. Setup problems are explained by the pages themselves. */
export default function OutboundError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return <ErrorState message="Something went wrong while loading. Nothing was changed or sent." onRetry={retry} />;
}
