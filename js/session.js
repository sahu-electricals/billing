// Who is logged in on this device, and plain messages for errors.
import { USERS } from "./config.js";
import { GitHubError, Rejected } from "./db.js";

const KEY = "sahu.user";

export const currentUser = () => USERS.find((u) => u.id === localStorage.getItem(KEY)) ?? null;
export const logIn = (user) => localStorage.setItem(KEY, user.id);
export const logOut = () => localStorage.removeItem(KEY);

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
