/** Report generation follows server-confirmed completion, including legacy expiry. */
export function canGenerateOrientationReport(state: string) {
  return state === "completed" || state === "expired";
}

/** Reading earlier messages must never be interrupted by incoming text or polling. */
export function shouldFollowOrientationMessages(nearBottom: boolean, patientSent: boolean) {
  return nearBottom || patientSent;
}

export function canExportOrientationReport(ended: boolean, ratingHandled: boolean, released: boolean) {
  return ended && ratingHandled && released;
}