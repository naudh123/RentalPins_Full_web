/** Map Firebase Auth errors to user-friendly copy. */

function getAuthCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    return String((err as { code: string }).code);
  }
  return "";
}

export function mapAuthError(err: unknown): string {
  const code = getAuthCode(err);

  switch (code) {
    case "auth/invalid-phone-number":
      return "Enter a valid mobile number with country code (e.g. +91 98765 43210).";
    case "auth/missing-phone-number":
      return "Enter your mobile number including country code.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "auth/captcha-check-failed":
    case "auth/invalid-app-credential":
    case "auth/missing-app-credential":
      return "Security check failed. Refresh the page and try again.";
    case "auth/invalid-verification-code":
      return "That code is incorrect. Check the SMS and try again.";
    case "auth/code-expired":
      return "This code has expired. Tap Send OTP to get a new one.";
    case "auth/session-expired":
      return "Session expired. Request a new OTP.";
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";
    case "auth/popup-blocked":
      return "Pop-up blocked. Allow pop-ups for this site and try again.";
    case "auth/account-exists-with-different-credential":
      return "This email is already registered with another sign-in method. Try phone OTP.";
    case "auth/credential-already-in-use":
      return "This phone number is linked to another account.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not enabled. Contact support.";
    default:
      if (err instanceof Error && err.message && !err.message.startsWith("Firebase:")) {
        return err.message;
      }
      if (code) {
        return "Sign-in failed. Please try again or use phone OTP.";
      }
      return err instanceof Error ? err.message : "Something went wrong. Please try again.";
  }
}
