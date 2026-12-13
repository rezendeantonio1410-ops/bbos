const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  subscribeAccount,
  instagramConfig,
  signedByMeta,
  incomingMessages,
} = require("../dist/bisu-instagram");
const { assistInbound } = require("../dist/bisu-assist");

const config = {
  appId: "100",
  appSecret: "synthetic",
  signingSecret: "synthetic-sign",
  verifyToken: "test",
  companyId: "test",
  redirectUri: "https://bbos.example/api/bisu/instagram/callback",
  version: "v27.0",
};
const responses = () => [
  {
    data: [
      {
        access_token: "test-short",
        user_id: "111",
        permissions:
          "instagram_business_basic,instagram_business_manage_messages",
      },
    ],
  },
  { access_token: "test-long", expires_in: 5000000 },
  { username: "bispo.coffees", user_id: "111" },
  { success: true },
];
function mockMeta(list, calls) {
  return async (url, init) => {
    calls.push({ url: new URL(url), init });
    return Response.json(list.shift());
  };
}
test("OAuth subscribes only to messages for the expected account", async () => {
  const calls = [];
  const account = await subscribeAccount(
    config,
    "test-code",
    mockMeta(responses(), calls),
  );
  assert.equal(account.accountId, "111");
  assert.equal(account.username, "bispo.coffees");
  assert(!JSON.stringify(account).includes("test-long"));
  assert.equal(calls[3].url.pathname, "/v27.0/111/subscribed_apps");
  assert.equal(calls[3].init.body.get("subscribed_fields"), "messages");
  assert.equal(calls[3].init.headers.Authorization, "Bearer test-long");
});
test("documents also allow a data envelope for the account profile", async () => {
  const list = responses();
  list[2] = { data: [list[2]] };
  assert.equal(
    (await subscribeAccount(config, "test", mockMeta(list, []))).accountId,
    "111",
  );
});
test("wrong account, missing scopes, rate limiting and failed subscription do not authorize", async () => {
  for (const [modify, expected] of [
    [(r) => (r[2].username = "another"), 3],
    [(r) => (r[0].data[0].permissions = "instagram_business_basic"), 1],
    [(r) => (r[3].success = false), 4],
  ]) {
    const calls = [],
      list = responses();
    modify(list);
    await assert.rejects(
      subscribeAccount(config, "test", mockMeta(list, calls)),
    );
    assert.equal(calls.length, expected);
  }
  await assert.rejects(
    subscribeAccount(
      config,
      "test",
      async () => new Response(null, { status: 429 }),
    ),
  );
});
test("only verified raw bytes and eligible inbound messages are accepted", () => {
  const raw = Buffer.from('{"test": true}');
  const signature =
    "sha256=" + crypto.createHmac("sha256", "test").update(raw).digest("hex");
  assert(signedByMeta(raw, signature, "test"));
  assert(!signedByMeta(Buffer.from('{"test":true}'), signature, "test"));
  assert(!signedByMeta(raw, undefined, "test"));
  assert.equal(instagramConfig({}), null);
  const event = {
    sender: { id: "2" },
    recipient: { id: "1" },
    timestamp: Date.now(),
    message: { mid: "m1", text: "Oi" },
  };
  const entries = incomingMessages({
    object: "instagram",
    entry: [
      {
        id: "1",
        messaging: [
          event,
          { ...event, recipient: { id: "3" } },
          { ...event, message: { ...event.message, is_echo: true } },
          { ...event, read: {}, message: undefined },
        ],
      },
    ],
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].text, "Oi");
});
test("marks multiple interests as candidates for human review", () => {
  assert.deepEqual(
    assistInbound("Quero revender café com minha marca").interests,
    ["white_label", "resale"],
  );
  assert.deepEqual(assistInbound("Olá").interests, []);
});
