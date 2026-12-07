
export const MAX_REASON_LENGTH = 500;


export function cleanReason(reason: string | undefined | null) {
  const trimmed = reason?.trim();
  return trimmed ? trimmed.slice(0, MAX_REASON_LENGTH) : null;
}
