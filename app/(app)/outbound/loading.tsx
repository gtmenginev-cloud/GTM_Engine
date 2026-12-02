import { Skeleton } from '@/components/outbound/ws/bits';

export default function Loading() {
  return <><Skeleton rows={2} label="Loading" /><Skeleton rows={8} label="Loading rows" /></>;
}
