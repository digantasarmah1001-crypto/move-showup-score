// "Discard draft?" guard: a screen with unsaved input registers a check the back button asks first.
let guard: (() => boolean) | null = null;
export function setLeaveGuard(check: (() => boolean) | null) { guard = check; }
export function canLeave() { return guard ? guard() : true; }
