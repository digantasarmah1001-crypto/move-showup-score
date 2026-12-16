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
export const photoSrc = (plan: Plan) => `${process.env.NEXT_PUBLIC_BASE_PATH}/img/${photoKey(plan)}.jpg`;
export const photoCredit = (plan: Plan) => CREDITS[photoKey(plan)];
