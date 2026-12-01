let channelSequence = 0;

export function queueRealtimeTopic(page: string, branchId: string, date: string) {
  // Supabase can still hold the previous topic while its unsubscribe resolves.
  return `${page}:${branchId}:${date}:${++channelSequence}`;
}

export function affectsQueueDate(
  event: { old?: Record<string, unknown>; new?: Record<string, unknown> },
  date: string,
) {
  const previousDate = event.old?.queue_date;
  const nextDate = event.new?.queue_date;
  // Deletes and Cloudflare preview notices may omit the date.
  return previousDate === date || nextDate === date || (!previousDate && !nextDate);
}
