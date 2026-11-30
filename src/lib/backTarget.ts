/** Where a "Back" button should go. React Router marks the first entry of a session with key "default":
 *  if we are past it, real in-app history exists and we go back in it; otherwise we use the logical parent page. */
export const backTarget = (locationKey: string, fallback: string): -1 | string => (locationKey !== 'default' ? -1 : fallback);
