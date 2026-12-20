// What a sign-in page says for each reason a sign-in can fail. The reasons travel as short
// codes in the address, so unknown ones get a plain sentence and are never shown as typed.
const MESSAGES = {
  TOO_MANY_TRIES: "Too many tries. Please wait a few minutes.",
  ACCOUNT_OFF: "This account is switched off. Please ask the café's owner.",
  TRY_AGAIN: "Something went wrong on our side. Please try again.",
  "google-unverified": "Google hasn't confirmed that email address. Please use your phone or email.",
  "google-staff": "That address belongs to a member of staff. Please use the staff sign-in with your password.",
  "google-cafe": "Please start from your café's own address and try again.",
  OAuthCallback: "Google didn't finish signing you in. Please try again.",
  OAuthSignin: "Google didn't finish signing you in. Please try again.",
};

export function signInMessage(code, wrong = "Those details didn't match. Please check them.") {
  if (!code) return "";
  if (Object.hasOwn(MESSAGES, code)) return MESSAGES[code];
  return code === "CredentialsSignin" ? wrong : "We couldn't sign you in. Please try again.";
}
