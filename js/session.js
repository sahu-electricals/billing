// Who is logged in on this device, and plain messages for errors.
import { GitHubError, Rejected } from "./db.js";

const KEY = "sahu.session"; // { name, via: "master" | "secondary", stamp }
const AUTH = "sahu.auth"; // last known secondary-password record, for logging in offline

/** { name, via, stamp } or null. */
export function currentUser() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s?.name ? s : null;
  } catch {
    return null;
  }
}
export const logIn = (session) => localStorage.setItem(KEY, JSON.stringify(session));
export const logOut = () => localStorage.removeItem(KEY);
export const isOwner = () => currentUser()?.via === "master";

export const cachedAuth = () => {
  try {
    return JSON.parse(localStorage.getItem(AUTH));
  } catch {
    return null;
  }
};
export const cacheAuth = (auth) => (auth ? localStorage.setItem(AUTH, JSON.stringify(auth)) : localStorage.removeItem(AUTH));

/**
 * Logged in with the secondary password, and it has been changed since:
 * that login no longer counts.
 */
export function outdated(auth) {
  const user = currentUser();
  return user?.via === "secondary" && (auth?.changedAt ?? null) !== (user.stamp ?? null);
}

/** A short Hindi + English message for anything that went wrong while saving or loading. */
export function explain(error) {
  if (error instanceof Rejected) return error.message;
  if (error instanceof GitHubError) {
    if (error.status === 0) return "इंटरनेट नहीं है, फिर कोशिश करें · No internet, try again";
    if (error.status === 401) {
      window.dispatchEvent(new Event("sahu:needs-token"));
      return "ऑनलाइन कनेक्शन (टोकन) गलत या पुराना है · The online token is wrong or expired";
    }
    if (error.status === 403 || error.status === 404) {
      window.dispatchEvent(new Event("sahu:needs-token"));
      return "डेटा रिपॉजिटरी नहीं खुली, टोकन की अनुमति देखें · Can't open the data repository, check the token";
    }
    if (error.status === 409) return "अभी बहुत लोग एक साथ सेव कर रहे हैं, फिर कोशिश करें · Busy, try again";
  }
  console.error(error);
  return "कुछ गड़बड़ हुई, फिर कोशिश करें · Something went wrong, try again";
}
