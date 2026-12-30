/** Better Auth 1.7 social sign-in request shared by both browser and popup paths.
 * Preserve caller-controlled return/error navigation; the library still owns state and PKCE.
 */
export function brokerSocialSignInBody(
  providerId: string,
  callbackURL: string,
  errorCallbackURL?: string,
) {
  return { provider: providerId, callbackURL, errorCallbackURL, disableRedirect: true };
}
