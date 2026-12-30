import assert from "node:assert/strict";
import test from "node:test";
import { createAuthClient } from "better-auth/client";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { brokerSocialSignInBody } from "./oauth-request.ts";
import { GROK_PROVIDERS } from "./providers.ts";

test("social request preserves configured provider identities and explicitly controlled return navigation", () => {
  for (const { providerId } of GROK_PROVIDERS) {
    assert.deepEqual(
      brokerSocialSignInBody(providerId, "/auth/popup?done=1", "/auth/popup?done=1&error=1"),
      {
        provider: providerId,
        callbackURL: "/auth/popup?done=1",
        errorCallbackURL: "/auth/popup?done=1&error=1",
        disableRedirect: true,
      },
    );
  }
});

test("installed client sends the documented social endpoint with an inert fetch", async () => {
  let observed: { path: string; body: unknown } | undefined;
  const client = createAuthClient({
    baseURL: "https://fixture.invalid",
    fetchOptions: {
      customFetchImpl: async (input, init) => {
        const request = new Request(input, init);
        observed = { path: new URL(request.url).pathname, body: await request.json() };
        return Response.json({ url: "https://broker.invalid/authorize", redirect: false });
      },
    },
  });
  const body = brokerSocialSignInBody("grok-google", "/return", "/error");
  const response = await client.signIn.social(body);
  assert.deepEqual(observed, { path: "/api/auth/sign-in/social", body });
  assert.equal(response.data?.url, "https://broker.invalid/authorize");
  assert.equal(response.error, null);
});

test("static OAuth provider uses the provider id without silently falling back to another account subject", async () => {
  const plugin = genericOAuth({
    config: [
      {
        providerId: "fixture",
        clientId: "fixture-client",
        clientSecret: "inert-test-only",
        authorizationUrl: "https://broker.invalid/authorize",
        tokenUrl: "https://broker.invalid/token",
        userInfoUrl: "https://broker.invalid/userinfo",
        scopes: ["openid", "profile", "email"],
      },
    ],
  });
  const context = {
    socialProviders: [],
    logger: { warn() {}, error() {} },
  } as unknown as Parameters<typeof plugin.init>[0];
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async () => {
    networkCalls++;
    throw new Error("Network not allowed in fixture");
  };
  try {
    const result = await plugin.init(context);
    const provider = result.context.socialProviders[0];
    assert(provider.accountSubject);
    assert.equal(
      await provider.accountSubject({ tokens: {}, profile: { id: "account-id", sub: "other-id" } }),
      "account-id",
    );
    assert.equal(await provider.accountSubject({ tokens: {}, profile: { sub: "sub-only" } }), "");
    const redirectURI = "https://fixture.invalid/api/auth/callback/fixture";
    const authUrl = await provider.createAuthorizationURL({
      state: "fixture-state",
      codeVerifier: "a".repeat(43),
      redirectURI,
    });
    assert.equal(authUrl.origin, "https://broker.invalid");
    assert.equal(authUrl.searchParams.get("redirect_uri"), redirectURI);
    assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
    assert.equal(networkCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
