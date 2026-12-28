export const ENOUGH_PHOTOS = 6;
export const ENOUGH_ABOUT = 60; // Characters: two short sentences

interface Page {
  details: { bio: string; startingPricePaise: number | null; styles: string[]; hours: string };
  photos: unknown[];
  profilePhotoId: string | null;
}

/* What an artist still has to do. "Find an artist" only shows pages where
   every step with isNeeded is done. The function find_artists() in the
   database has the same rule. */
export function pageSteps({ details, photos, profilePhotoId }: Page) {
  const about = [...details.bio.trim()].length;
  return [
    { id: "photos", isNeeded: true, isDone: photos.length >= ENOUGH_PHOTOS, name: `Add ${ENOUGH_PHOTOS} photos of your work`, now: `${photos.length} of ${ENOUGH_PHOTOS}` },
    { id: "about", isNeeded: true, isDone: about >= ENOUGH_ABOUT, name: "Write two sentences about yourself", now: about ? "A little longer" : "" },
    { id: "price", isNeeded: true, isDone: Boolean(details.startingPricePaise), name: "Say where your prices start", now: "" },
    { id: "face", isNeeded: false, isDone: Boolean(profilePhotoId), name: "Add your photo or logo", now: "" },
    { id: "styles", isNeeded: false, isDone: details.styles.length > 0, name: "Choose your styles", now: "" },
    { id: "hours", isNeeded: false, isDone: Boolean(details.hours.trim()), name: "Add your opening hours", now: "" },
  ];
}

export const isFinished = (page: Page) => pageSteps(page).every((step) => step.isDone || !step.isNeeded);
