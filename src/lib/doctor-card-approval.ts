/** New cards awaiting manual review stay unbookable unless the server confirms approval. */
export function doctorCardAwaitingApproval(requiresApproval: boolean | undefined, serverApproved: boolean | null | undefined): boolean {
  return requiresApproval === true && serverApproved !== true;
}