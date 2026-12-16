// Plan photos and welcome-back scenes: real, freely licensed photos (Wikimedia Commons and Flickr, CC BY / CC BY-SA).
// Every photo is credited on the plan page and on /credits.
import credits from "./photo-credits.json";
import type { Category, Plan } from "./types";

const CATEGORY_PHOTO: Record<Category, string> = {
  Sport: "cat-sport", Drinks: "cat-drinks", Walk: "cat-walk", Food: "cat-food", Culture: "cat-culture",
};

export type PhotoCredit = { license: string; author: string; source: string };
export const CREDITS = credits as Record<string, PhotoCredit>;

export const photoKey = (plan: Plan) => plan.image ?? CATEGORY_PHOTO[plan.category];
// The host's own photo wins; otherwise the preset photo for the plan (or its category).
export const photoSrc = (plan: Plan) => plan.photo ?? `${process.env.NEXT_PUBLIC_BASE_PATH}/img/${photoKey(plan)}.jpg`;
export const presetSrc = (category: Category) => `${process.env.NEXT_PUBLIC_BASE_PATH}/img/${CATEGORY_PHOTO[category]}.jpg`;
export const photoCredit = (plan: Plan): PhotoCredit | undefined => (plan.photo ? undefined : CREDITS[photoKey(plan)]);
