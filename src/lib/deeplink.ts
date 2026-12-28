// Tiny same-app deep-link bus.
// Lets one screen ask another to open a specific sub-view, even when the
// target screen is not mounted yet (the request is held until it is).

type Listener = () => void;

let pendingReview = false;
const reviewListeners = new Set<Listener>();

/** Ask the Life screen to open its Sunday review view. */
export const requestReview = () => {
  pendingReview = true;
  if (reviewListeners.size > 0) {
    // someone is mounted and can handle it right now
    reviewListeners.forEach((l) => l());
    pendingReview = false;
  }
};

/** Did a review request arrive that nobody was around to handle? Consumes it. */
export const consumeReviewRequest = (): boolean => {
  if (pendingReview) {
    pendingReview = false;
    return true;
  }
  return false;
};

/** Subscribe to review requests. Returns an unsubscribe fn. */
export const onReviewRequest = (l: Listener): (() => void) => {
  reviewListeners.add(l);
  return () => {
    reviewListeners.delete(l);
  };
};

// ---- Life › People (from the gentle "someone you miss" notification) ----
let pendingPeople = false;
const peopleListeners = new Set<Listener>();

/** Ask the Life screen to open People. */
export const requestPeople = () => {
  pendingPeople = true;
  if (peopleListeners.size > 0) {
    peopleListeners.forEach((l) => l());
    pendingPeople = false;
  }
};

export const consumePeopleRequest = (): boolean => {
  if (pendingPeople) {
    pendingPeople = false;
    return true;
  }
  return false;
};

export const onPeopleRequest = (l: Listener): (() => void) => {
  peopleListeners.add(l);
  return () => {
    peopleListeners.delete(l);
  };
};
