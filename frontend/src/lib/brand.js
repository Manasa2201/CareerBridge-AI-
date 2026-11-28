// One place for the product name and the official project title.
import { useEffect } from "react";

export const APP_NAME = "CareerBridge AI";
export const PROJECT_TITLE = "Smart Placement & Internship Portal with Skill-Gap Tracker";
export const SHORT_TITLE = "Smart Placement & Internship Portal";
export const PROJECT_SUMMARY =
  "Placement and internship workflows with skill-gap recommendations for students.";

/** Browser-tab title for the current page, e.g. "Skill Gap Tracker | CareerBridge AI – Smart Placement & Internship Portal". */
export function usePageTitle(pageTitle) {
  useEffect(() => {
    document.title = pageTitle
      ? `${pageTitle} | ${APP_NAME} – ${SHORT_TITLE}`
      : `${APP_NAME} – ${PROJECT_TITLE}`;
  }, [pageTitle]);
}
