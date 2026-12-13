const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac, createHash, randomUUID } = require("node:crypto");
const { NestFactory } = require("@nestjs/core");
const { prisma } = require("@bbos/database");
const { AppModule } = require("../dist/app.module");
const {
  BisuInstagramInboxService,
} = require("../dist/bisu-instagram-inbox.service");
require("reflect-metadata");

test("DM, replay, tenant boundaries, operator review, attribution and deletion through HTTP", async (t) => {
  const nonce = randomUUID(),
    companyId = "bisu-e2e-" + nonce,
    foreignId = companyId + "-other",
    accountId = "1001";
  Object.assign(process.env, {
    BISU_CRM_ENABLED: "true",
    BISU_IG_APP_ID: "100",
    BISU_IG_APP_SECRET: "test",
    BISU_META_APP_SECRET: "test-signing",
    BISU_IG_VERIFY_TOKEN: "test-verification",
    BISU_IG_COMPANY_ID: companyId,
    BISU_IG_REDIRECT_URI: "https://bbos.example/api/bisu/instagram/callback",
    BISU_IG_GRAPH_VERSION: "v27.0",
  });
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: false,
    abortOnError: false,
  });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  t.after(async () => {
    await app.close();
    await prisma.company.deleteMany({
      where: { id: { in: [companyId, foreignId] } },
    });
    await prisma.$disconnect();
  });
  async function waitForInbox() {
    // Another worker can own a locked row while this worker sees an empty batch.
    const worker = app.get(BisuInstagramInboxService);
    const deadline = Date.now() + 15000;
    do {
      await worker.drain();
      if (
        !(await prisma.bisuInstagramInbox.count({
          where: { accountId, processedAt: null },
        }))
      )
        return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    } while (Date.now() < deadline);
    assert.fail("A fila não terminou no prazo.");
  }
  const base = (await app.getUrl()) + "/api/bisu/";
  for (const id of [companyId, foreignId])
    await prisma.company.create({
      data: { id, name: id, tradeName: id, taxId: id },
    });
  const sellerPartner = await prisma.storefrontPartner.create({
    data: { companyId, name: "Carteira de teste" },
  });
  async function session(companyId, role) {
    const token = randomUUID();
    await prisma.user.create({
      data: {
        companyId,
        storefrontPartnerId: role === "SALES" ? sellerPartner.id : null,
        name: "Pessoa de teste",
        email: token + "@example.invalid",
        passwordHash: "unused-in-test",
        role,
        sessions: {
          create: {
            tokenHash: createHash("sha256").update(token).digest("hex"),
            expiresAt: new Date(Date.now() + 600000),
          },
        },
      },
    });
    return "bbos_session=" + token;
  }
  const admin = await session(companyId, "ADMIN"),
    seller = await session(companyId, "SALES"),
    outsider = await session(foreignId, "ADMIN"),
    disallowed = await session(companyId, "FINANCE");
  const call = (path, cookie, method = "GET", payload) =>
    fetch(base + path, {
      method,
      redirect: "manual",
      headers: { "content-type": "application/json", cookie: cookie || "" },
      body: payload ? JSON.stringify(payload) : undefined,
    });
  const json = async (response, expected) => {
    const body = await response.text();
    assert.equal(response.status, expected, body);
    return body ? JSON.parse(body) : null;
  };
  await json(await call("people"), 401);
  await json(await call("people", disallowed), 403);
  process.env.BISU_CRM_ENABLED = "false";
  await json(await call("people", admin), 404);
  process.env.BISU_CRM_ENABLED = "true";
  const status = await json(await call("instagram/status", admin), 200);
  assert.equal(status.state, "authorization");
  await json(await call("instagram/authorize", seller, "POST"), 403);
  const { url } = await json(
    await call("instagram/authorize", admin, "POST"),
    201,
  );
  const state = new URL(url).searchParams.get("state");
  const cancelled = "instagram/callback?error=access_denied&state=" + state;
  await json(await call(cancelled, outsider), 403);
  assert.equal((await call(cancelled, admin)).status, 303);
  await json(await call(cancelled, admin), 400);
  const verification = await call(
    "instagram/webhook?hub.mode=subscribe&hub.verify_token=test-verification&hub.challenge=1234",
  );
  assert.equal(await verification.text(), "1234");
  await json(
    await call(
      "instagram/webhook?hub.mode=subscribe&hub.verify_token=incorrect&hub.challenge=1234",
    ),
    403,
  );
  await prisma.bisuInstagramAccount.create({
    data: {
      companyId,
      accountId,
      username: "bispo.coffees",
      authorizedAt: new Date(),
      expiresAt: new Date(Date.now() + 100000),
    },
  });
  const timestamp = Date.now();
  const event = {
    sender: { id: "20" },
    recipient: { id: accountId },
    timestamp,
    message: { mid: "m1", text: "Quero café com a minha marca" },
  };
  function deliver(events, valid = true) {
    const body = JSON.stringify({
      object: "instagram",
      entry: [{ id: accountId, messaging: events }],
    });
    return fetch(base + "instagram/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256":
          "sha256=" +
          createHmac("sha256", valid ? "test-signing" : "wrong")
            .update(body)
            .digest("hex"),
      },
      body,
    });
  }
  await json(await deliver([event], false), 403);
  const other = {
    ...event,
    message: { mid: "m2", text: "Também tenho cafeteria" },
  };
  for (const response of await Promise.all([
    deliver([event, other]),
    deliver([event, other]),
    deliver([{ ...event, recipient: { id: "999" } }]),
  ]))
    await json(response, 200);
  await waitForInbox();
  const people = await json(await call("people", admin), 200);
  assert.equal(people.length, 1);
  const id = people[0].id;
  assert.equal((await json(await call("people", seller), 200)).length, 0);
  await json(await call("people/" + id + "/history", seller), 404);
  await json(
    await call("people/" + id + "/name", seller, "PATCH", {
      displayName: "Sem acesso",
    }),
    404,
  );
  await json(await call("people/operators", seller), 403);
  const operator = await prisma.user.findFirstOrThrow({
    where: { companyId, storefrontPartnerId: sellerPartner.id },
  });
  await json(
    await call("people/" + id + "/owner", admin, "PATCH", {
      ownerId: operator.id,
    }),
    200,
  );
  assert.equal((await json(await call("people", seller), 200)).length, 1);

  assert.equal(
    (await json(await call("people/" + id + "/history", admin), 200)).filter(
      (e) => e.kind === "instagram_message",
    ).length,
    2,
  );
  assert.deepEqual(people[0].interests.map((v) => v.interest).sort(), [
    "hospitality",
    "white_label",
  ]);
  assert.equal(
    (await json(await call("instagram/status", seller), 200)).state,
    "receiving",
  );
  assert.equal((await json(await call("people", outsider), 200)).length, 0);
  await json(await call("people/" + id + "/history", outsider), 404);
  await json(
    await call("people/" + id + "/stage", outsider, "PATCH", { stage: "WIN" }),
    404,
  );
  await json(
    await call("people/" + id + "/interests", seller, "PATCH", {
      interests: ["white_label"],
      confirmed: "white_label",
    }),
    200,
  );
  await json(
    await call("people/" + id + "/notes", seller, "POST", {
      note: "Volume confirmado",
    }),
    201,
  );
  await json(
    await call("people/" + id + "/stage", seller, "PATCH", { stage: "WIN" }),
    200,
  );
  const opp = await json(
    await call("people/" + id + "/opportunities", seller, "POST", {
      interest: "white_label",
      nextAction: "Preparar amostra",
    }),
    201,
  );
  const customer = await prisma.customer.create({
    data: { companyId, name: "Teste" },
  });
  const order = await prisma.salesOrder.create({
    data: {
      companyId,
      customerId: customer.id,
      code: "TEST-" + nonce,
      status: "INVOICED",
      quantity: 1,
      unitPrice: 50,
      totalAmount: 50,
      invoicedAt: new Date(),
    },
  });
  const link = "people/" + id + "/opportunities/" + opp.id + "/order";
  await json(await call(link, seller, "PATCH", { code: order.code }), 400);
  await prisma.salesOrder.update({
    where: { id: order.id },
    data: { createdByStorefrontPartnerId: sellerPartner.id },
  });
  await json(await call(link, seller, "PATCH", { code: order.code }), 200);
  await json(await call(link, seller, "PATCH", { code: order.code }), 200);
  const second = await json(
    await call("people/" + id + "/opportunities", seller, "POST", {
      interest: "white_label",
      nextAction: "Segunda entrega",
    }),
    201,
  );
  const otherOrder = await prisma.salesOrder.create({
    data: {
      companyId,
      customerId: customer.id,
      createdByStorefrontPartnerId: sellerPartner.id,
      code: "USD-" + nonce,
      status: "INVOICED",
      orderType: "SAMPLE",
      quantity: 1,
      unitPrice: 10,
      totalAmount: 10,
      currency: "USD",
      invoicedAt: new Date(),
    },
  });
  const secondLink = "people/" + id + "/opportunities/" + second.id + "/order";
  await json(
    await call(secondLink, seller, "PATCH", { code: otherOrder.code }),
    400,
  );
  await prisma.salesOrder.update({
    where: { id: otherOrder.id },
    data: { orderType: "COMMERCIAL" },
  });
  await json(
    await call(secondLink, seller, "PATCH", { code: otherOrder.code }),
    200,
  );
  const f = await json(
    await call(
      "people/funnel?days=7&channel=instagram&interest=white_label",
      seller,
    ),
    200,
  );
  assert.equal(f.total, 1);
  assert.equal(f.converted, 1);
  assert.deepEqual(f.billedAmounts, [
    { currency: "BRL", value: "50" },
    { currency: "USD", value: "10" },
  ]);
  assert.equal(f.billedOrders, 2);
  assert.equal(
    (await json(await call("people/funnel?channel=manual", seller), 200)).total,
    0,
  );
  await json(
    await deliver([{ ...other, message: { mid: "m2", is_deleted: true } }]),
    200,
  );
  await json(await deliver([other]), 200);
  await waitForInbox();
  const afterRemoval = await json(
    await call("people/" + id + "/history", seller),
    200,
  );
  assert(!JSON.stringify(afterRemoval).includes("Também tenho cafeteria"));
  await json(await call("people/" + id, seller, "DELETE"), 403);
  await json(await call("people/" + id, admin, "DELETE"), 200);
  await json(await deliver([event]), 200);
  await waitForInbox();
  assert.equal((await json(await call("people", admin), 200)).length, 0);
  assert.equal(
    await prisma.bisuRelationshipEvent.count({ where: { companyId } }),
    0,
  );
  await prisma.salesOrder.deleteMany({
    where: { id: { in: [order.id, otherOrder.id] } },
  });
  await prisma.customer.delete({ where: { id: customer.id } });
});
