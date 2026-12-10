import { TEST_ADDRESS } from "@hemilabs/anvil-fork-setup/utils";
import { type Page, expect } from "@playwright/test";
import { sVusdAddress } from "@vetro-protocol/earn";
import { gatewayAddresses } from "@vetro-protocol/gateway";
import { getRedeemRequest } from "@vetro-protocol/gateway/actions";
import { type Hex, maxUint256, parseUnits } from "viem";
import { getBlock, getTransactionReceipt } from "viem/actions";
import { approve, balanceOf } from "viem-erc20/actions";

import { fastForwardTime } from "../scripts/fastForwardTime.ts";
import { setRedeemDelay } from "../scripts/redeemDelay.ts";
import { requestRedeem } from "../scripts/requestRedeem.ts";
import { setDepositActive } from "../scripts/setDepositActive.ts";
import { whitelistInstantRedeem } from "../scripts/whitelistInstantRedeem.ts";

import {
  ANVIL_URL,
  createEthereumClient,
  createTestWalletClient,
} from "./anvil";
import { test } from "./fixtures/wallet";
import { getMainnetToken, waitForBalance } from "./helpers";
import {
  cancelInWallet,
  mineBlock,
  pauseDepositsBefore,
  pauseMining,
  replaceWith,
  resumeMining,
  speedUp,
} from "./mining";

const usdc = getMainnetToken("USDC");
const usdcSymbol = new RegExp(usdc.symbol);
const vusd = getMainnetToken("VUSD");
const SWAP_AMOUNT_DISPLAY = "1";
const SWAP_AMOUNT = parseUnits(SWAP_AMOUNT_DISPLAY, usdc.decimals);
const REDEEM_AMOUNT_DISPLAY = "2";
const REDEEM_AMOUNT = parseUnits(REDEEM_AMOUNT_DISPLAY, vusd.decimals);
const CHAIN_TIMEOUT = 40_000;

const publicClient = createEthereumClient();

const readBalance = (address: Hex) =>
  balanceOf(publicClient, { account: TEST_ADDRESS, address });

const approveGateway = async function (token: Hex) {
  const walletClient = createTestWalletClient();
  const hash = await approve(walletClient, {
    address: token,
    amount: maxUint256,
    spender: gatewayAddresses[0],
  });
  await publicClient.waitForTransactionReceipt({ hash });
};

const walletButton = (page: Page) =>
  page.getByRole("button", { name: /^0x[a-f0-9]{4}/i });

const progressDrawer = (page: Page) =>
  page.getByRole("dialog", { name: "Swap in progress" });

const counter = (page: Page, count: number) =>
  page.getByRole("button", { name: `Transactions in progress: ${count}` });

const attentionCounter = (page: Page, count: number) =>
  page.getByRole("button", {
    name: `Transactions that need attention: ${count}`,
  });

const anyCounter = (page: Page) =>
  page.getByRole("button", {
    name: /^Transactions (in progress|that need attention):/,
  });

// The app classifies a replacement only after it read the signed transaction
const waitForAppRead = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().postData()?.includes("eth_getTransactionByHash") ??
      false,
    { timeout: CHAIN_TIMEOUT },
  );

const waitForSent = (hashes: Hex[], count: number) =>
  expect.poll(() => hashes.length, { timeout: CHAIN_TIMEOUT }).toBe(count);

const closeDrawer = async function (page: Page) {
  const drawer = progressDrawer(page);
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();
};

const reopenFromCounter = async function (page: Page) {
  await anyCounter(page).click();
  await expect(page.getByRole("dialog", { name: "Wallet" })).toBeHidden();
};

const openMintForm = async function (page: Page) {
  await page.goto("/swap");
  await expect(walletButton(page)).toBeVisible({ timeout: 30_000 });
  const fromTokenSelector = page
    .getByRole("button", { name: "Select token to swap" })
    .first();
  await fromTokenSelector.click();
  const dialog = page.getByRole("dialog", { name: "Select a token" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: usdcSymbol }).first().click();
  await expect(fromTokenSelector).toContainText(usdcSymbol);
  await expect(dialog).toBeHidden();
};

const fillAmount = (page: Page, value: string) =>
  page.locator('input[type="text"]:not([disabled])').first().fill(value);

const submitMint = async function (page: Page) {
  await fillAmount(page, SWAP_AMOUNT_DISPLAY);
  await page.getByRole("button", { name: /^swap$/i }).click();
};

const openRedeemForm = async function (page: Page) {
  await page.goto("/swap");
  await expect(
    page.getByRole("button", { name: "Select token to swap" }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Toggle swap direction" }).click();
  await expect(page).toHaveURL(/[?&]mode=redeem/);
  await expect(walletButton(page)).toBeVisible({ timeout: 30_000 });
};

const selectRedeemOutputUsdc = async function (page: Page) {
  const toTokenSelector = page
    .getByText("You will receive")
    .locator("../..")
    .getByRole("button", { name: "Select token to swap" });
  await toTokenSelector.click();
  const dialog = page.getByRole("dialog", { name: "Select a token" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: usdcSymbol }).first().click();
  await expect(toTokenSelector).toContainText(usdcSymbol);
};

test("close the mint drawer and reopen it from the counter", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  const [usdcBefore, vusdBefore] = await Promise.all([
    readBalance(usdc.address),
    readBalance(vusd.address),
  ]);
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);

  await expect(counter(page, 1)).toBeVisible();
  await reopenFromCounter(page);
  const drawer = progressDrawer(page);
  await expect(drawer.getByText("Confirm swap")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Retry" })).toBeHidden();
  await expect(page.getByText("Swap successful")).toBeHidden();

  await mineBlock();
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(drawer).toBeHidden({ timeout: 15_000 });
  await expect(anyCounter(page)).toBeHidden();
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
  expect(await readBalance(vusd.address)).toBeGreaterThan(vusdBefore);
});

test("a mint continues after a reload, and the drawer opens again for the deposit signature", async function ({
  page,
  walletTxHashes,
}) {
  const [usdcBefore, vusdBefore] = await Promise.all([
    readBalance(usdc.address),
    readBalance(vusd.address),
  ]);
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);

  await page.reload();
  await expect(counter(page, 1)).toBeVisible({ timeout: 30_000 });
  const drawer = progressDrawer(page);
  await expect(drawer).toBeHidden();

  await mineBlock();
  await expect(drawer).toBeVisible({ timeout: CHAIN_TIMEOUT });
  await waitForSent(walletTxHashes, 2);
  await mineBlock();
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(anyCounter(page)).toBeHidden();
  expect(walletTxHashes).toHaveLength(2);
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
  expect(await readBalance(vusd.address)).toBeGreaterThan(vusdBefore);
});

test("a mint mined while the app is closed completes when the app opens", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  const usdcBefore = await readBalance(usdc.address);
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);

  await page.goto("about:blank");
  await mineBlock();
  await page.goto("/swap");

  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(anyCounter(page)).toBeHidden();
  expect(walletTxHashes).toHaveLength(1);
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
});

test("a mint that reverts with the drawer closed completes on Retry from the counter", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  // A pause and a resume give the treasury admin the keeper role, so the pause
  // during the test is one transaction.
  await setDepositActive({
    active: false,
    forkUrl: ANVIL_URL,
    token: usdc.address,
  });
  await setDepositActive({
    active: true,
    forkUrl: ANVIL_URL,
    token: usdc.address,
  });
  const usdcBefore = await readBalance(usdc.address);
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);

  await pauseDepositsBefore({ hash: walletTxHashes[0]!, token: usdc.address });
  await mineBlock();
  expect(
    (await getTransactionReceipt(publicClient, { hash: walletTxHashes[0]! }))
      .status,
  ).toBe("reverted");
  await resumeMining();
  await setDepositActive({
    active: true,
    forkUrl: ANVIL_URL,
    token: usdc.address,
  });

  await expect(attentionCounter(page, 1)).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await reopenFromCounter(page);
  await progressDrawer(page)
    .getByRole("button", { name: "Retry" })
    .click({ timeout: CHAIN_TIMEOUT });
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(anyCounter(page)).toBeHidden();
  expect(walletTxHashes).toHaveLength(2);
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
});

test("a closed mint continues on another page and the toast shows there", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  const usdcBefore = await readBalance(usdc.address);
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);

  await page.getByRole("link", { name: "Earn" }).first().click();
  await expect(page).toHaveURL(/\/earn/);
  await expect(counter(page, 1)).toBeVisible();
  await reopenFromCounter(page);
  await expect(progressDrawer(page).getByText("Confirm swap")).toBeVisible();

  await mineBlock();
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(page).toHaveURL(/\/earn/);
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);

  await page.getByRole("link", { name: "Swap" }).first().click();
  await expect(page).toHaveURL(/\/swap/);
  await expect(anyCounter(page)).toBeHidden();
});

test("a speed up completes the mint with the replacement hash", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  const usdcBefore = await readBalance(usdc.address);
  await openMintForm(page);
  await pauseMining();
  const appRead = waitForAppRead(page);
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);
  await appRead;
  const original = walletTxHashes[0]!;
  const faster = await speedUp(original);
  await mineBlock();

  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
  await expect(
    getTransactionReceipt(publicClient, { hash: original }),
  ).rejects.toThrow();
  expect(
    (await getTransactionReceipt(publicClient, { hash: faster })).status,
  ).toBe("success");

  await expect(progressDrawer(page)).toBeHidden({ timeout: 15_000 });
  await walletButton(page).click();
  const walletDrawer = page.getByRole("dialog", { name: "Wallet" });
  await expect(walletDrawer.locator(`a[href$="/tx/${faster}"]`)).toBeVisible();
  await expect(walletDrawer.locator(`a[href$="/tx/${original}"]`)).toHaveCount(
    0,
  );
});

for (const [name, replace, text] of [
  [
    "a wallet cancel",
    cancelInWallet,
    "You cancelled this transaction in your wallet.",
  ],
  [
    "a different transaction",
    replaceWith,
    "Another transaction replaced this one.",
  ],
] as const) {
  test(`a mint replaced by ${name} right after the signature pauses, and Retry completes it`, async function ({
    page,
    walletTxHashes,
  }) {
    await approveGateway(usdc.address);
    const usdcBefore = await readBalance(usdc.address);
    await openMintForm(page);
    await pauseMining();
    const appRead = waitForAppRead(page);
    await submitMint(page);
    await waitForSent(walletTxHashes, 1);
    await appRead;
    await replace(walletTxHashes[0]!);
    await mineBlock();

    const drawer = progressDrawer(page);
    await expect(drawer.getByText(text)).toBeVisible({
      timeout: CHAIN_TIMEOUT,
    });
    expect(await readBalance(usdc.address)).toBe(usdcBefore);
    await expect(attentionCounter(page, 1)).toBeVisible();

    await resumeMining();
    await drawer.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("Swap successful")).toBeVisible({
      timeout: CHAIN_TIMEOUT,
    });
    expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
    expect(walletTxHashes).toHaveLength(2);
  });
}

test("a slow pending mint shows the notice, then completes", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  await page.clock.install();
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);

  const drawer = progressDrawer(page);
  const notice = drawer.getByText(
    "This is taking longer than usual. You can speed it up in your wallet.",
  );
  await expect(notice).toBeHidden();
  // The app shows the slow notice 60 s after the transaction is pending.
  await page.clock.fastForward(60_000);
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await expect(drawer.getByRole("button", { name: "Retry" })).toBeHidden();

  await mineBlock();
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(notice).toBeHidden();
});

test("a rejected mint that is closed leaves no flow in progress", async function ({
  failTxAt,
  page,
}) {
  await approveGateway(usdc.address);
  const usdcBefore = await readBalance(usdc.address);
  failTxAt.add(0);
  await openMintForm(page);
  await submitMint(page);

  const drawer = progressDrawer(page);
  await expect(drawer.getByRole("button", { name: "Retry" })).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await closeDrawer(page);
  await expect(anyCounter(page)).toBeHidden();
  expect(await readBalance(usdc.address)).toBe(usdcBefore);
});

test("a rejected mint completes on Retry with one approve only", async function ({
  failTxAt,
  page,
  walletTxHashes,
}) {
  const usdcBefore = await readBalance(usdc.address);
  failTxAt.add(1);
  await openMintForm(page);
  await submitMint(page);

  const drawer = progressDrawer(page);
  await drawer
    .getByRole("button", { name: "Retry" })
    .click({ timeout: CHAIN_TIMEOUT });
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  expect(walletTxHashes).toHaveLength(2);
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
});

test("close the instant redeem drawer and reopen it from the counter", async function ({
  page,
  walletTxHashes,
}) {
  await whitelistInstantRedeem({
    address: TEST_ADDRESS,
    forkUrl: ANVIL_URL,
    gateway: gatewayAddresses[0],
  });
  await approveGateway(vusd.address);
  const [usdcBefore, vusdBefore] = await Promise.all([
    readBalance(usdc.address),
    readBalance(vusd.address),
  ]);
  await openRedeemForm(page);
  await selectRedeemOutputUsdc(page);
  await pauseMining();
  await fillAmount(page, REDEEM_AMOUNT_DISPLAY);
  await page.getByRole("button", { name: /^redeem$/i }).click();
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);
  await expect(counter(page, 1)).toBeVisible();
  await reopenFromCounter(page);
  await expect(progressDrawer(page).getByText("Confirm swap")).toBeVisible();

  await mineBlock();
  await expect(page.getByText("Swap successful")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  expect(await readBalance(vusd.address)).toBe(vusdBefore - REDEEM_AMOUNT);
  expect(await readBalance(usdc.address)).toBeGreaterThan(usdcBefore);
});

test("close the send-to-queue drawer and reopen it from the counter", async function ({
  page,
  walletTxHashes,
}) {
  await setRedeemDelay({
    address: TEST_ADDRESS,
    enableDelay: true,
    forkUrl: ANVIL_URL,
    gateway: gatewayAddresses[0],
  });
  await approveGateway(vusd.address);
  await openRedeemForm(page);
  await pauseMining();
  await fillAmount(page, REDEEM_AMOUNT_DISPLAY);
  await page.getByRole("button", { name: /send to queue/i }).click();
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);
  await expect(counter(page, 1)).toBeVisible();
  await reopenFromCounter(page);
  await expect(progressDrawer(page)).toBeVisible();

  await mineBlock();
  await expect(page.getByText(/sent to queue/i)).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  const [amountLocked] = await getRedeemRequest(publicClient, {
    address: gatewayAddresses[0],
    user: TEST_ADDRESS,
  });
  expect(amountLocked).toBe(REDEEM_AMOUNT);
});

const seedClaimableRequest = async function () {
  await setRedeemDelay({
    address: TEST_ADDRESS,
    enableDelay: true,
    forkUrl: ANVIL_URL,
    gateway: gatewayAddresses[0],
  });
  const { claimableAt } = await requestRedeem({
    address: TEST_ADDRESS,
    forkUrl: ANVIL_URL,
    gateway: gatewayAddresses[0],
    peggedTokenAmount: REDEEM_AMOUNT,
  });
  return claimableAt;
};

test("close the claim drawer and reopen it from the counter", async function ({
  page,
  walletTxHashes,
}) {
  const claimableAt = await seedClaimableRequest();
  const { timestamp: chainNow } = await getBlock(publicClient);
  const newTimestamp = await fastForwardTime({
    forkUrl: ANVIL_URL,
    seconds: Number(claimableAt - chainNow),
  });
  await page.clock.setFixedTime(Number(newTimestamp) * 1000);
  await page.goto("/swap");
  await expect(walletButton(page)).toBeVisible({ timeout: 30_000 });

  const redeemQueue = page.locator("#redeem-queue");
  const queueRedeemButton = redeemQueue.getByRole("button", {
    name: /^redeem$/i,
  });
  await expect(queueRedeemButton).toBeEnabled({ timeout: 30_000 });
  await queueRedeemButton.click();
  const drawer = page.getByRole("dialog", { name: /redeem your/i });
  await expect(drawer).toBeVisible();
  const outputSymbol = (
    await drawer
      .getByRole("button", { name: "Select token to swap" })
      .innerText()
  ).trim();
  const outputToken = getMainnetToken(outputSymbol);
  const outputBefore = await readBalance(outputToken.address);

  await drawer.getByRole("button", { name: "MAX" }).click();
  await pauseMining();
  await drawer.getByRole("button", { name: /^redeem$/i }).click();
  await waitForSent(walletTxHashes, 1);
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();

  await expect(counter(page, 1)).toBeVisible();
  await walletButton(page).click();
  const walletDrawer = page.getByRole("dialog", { name: "Wallet" });
  await walletDrawer
    .getByRole("button", { name: /Redeem/ })
    .first()
    .click();
  const reopened = page.getByRole("dialog", { name: /redeem your/i });
  await expect(reopened).toBeVisible();
  await expect(reopened.locator("input").first()).toHaveValue(
    REDEEM_AMOUNT_DISPLAY,
  );
  await expect(reopened.locator("input").first()).toBeDisabled();
  await expect(reopened.getByText(outputSymbol).first()).toBeVisible();

  await mineBlock();
  await expect(page.getByText("Redeem confirmed")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await waitForBalance({
    client: publicClient,
    token: outputToken.address,
  }).toBeGreaterThan(outputBefore);
});

test("close the cancel modal and reopen it from the counter", async function ({
  page,
  walletTxHashes,
}) {
  const vusdBefore = await readBalance(vusd.address);
  const claimableAt = await seedClaimableRequest();
  const { timestamp: chainNow } = await getBlock(publicClient);
  expect(chainNow).toBeLessThan(claimableAt);
  await page.clock.setFixedTime(Number(chainNow) * 1000);
  await page.goto("/swap");
  await expect(walletButton(page)).toBeVisible({ timeout: 30_000 });

  const redeemQueue = page.locator("#redeem-queue");
  await redeemQueue.getByRole("button", { name: "Cancel redeem" }).click();
  const modal = page.getByRole("dialog", { name: "Cancel redeem" });
  await pauseMining();
  await modal.getByRole("button", { name: "Cancel redeem" }).click();
  await waitForSent(walletTxHashes, 1);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await expect(counter(page, 1)).toBeVisible();
  await walletButton(page).click();
  await page
    .getByRole("dialog", { name: "Wallet" })
    .getByRole("button", { name: /cancel redeem/i })
    .first()
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Cancel redeem" })
      .getByRole("button", { name: "Cancelling..." }),
  ).toBeVisible();

  await mineBlock();
  await expect(page.getByText("Redeem cancelled")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await waitForBalance({ client: publicClient, token: vusd.address }).toBe(
    vusdBefore,
  );
  const [amountLocked] = await getRedeemRequest(publicClient, {
    address: gatewayAddresses[0],
    user: TEST_ADDRESS,
  });
  expect(amountLocked).toBe(0n);
});

test("a rejected cancel shows the failure in the modal, and Retry completes it", async function ({
  failTxAt,
  page,
  walletTxHashes,
}) {
  const vusdBefore = await readBalance(vusd.address);
  const claimableAt = await seedClaimableRequest();
  const { timestamp: chainNow } = await getBlock(publicClient);
  expect(chainNow).toBeLessThan(claimableAt);
  await page.clock.setFixedTime(Number(chainNow) * 1000);
  failTxAt.add(0);
  await page.goto("/swap");
  await expect(walletButton(page)).toBeVisible({ timeout: 30_000 });

  await page
    .locator("#redeem-queue")
    .getByRole("button", { name: "Cancel redeem" })
    .click();
  const modal = page.getByRole("dialog", { name: "Cancel redeem" });
  await modal.getByRole("button", { name: "Cancel redeem" }).click();

  await expect(
    modal.getByText(
      "The cancellation was not completed. Your VUSD is still in the queue.",
    ),
  ).toBeVisible({ timeout: CHAIN_TIMEOUT });
  await modal.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Redeem cancelled")).toBeVisible({
    timeout: CHAIN_TIMEOUT,
  });
  await expect(modal).toBeHidden();
  await waitForBalance({ client: publicClient, token: vusd.address }).toBe(
    vusdBefore,
  );
  expect(walletTxHashes).toHaveLength(1);
});

test("blocks a second swap while one is in progress", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  const usdcBefore = await readBalance(usdc.address);
  await openMintForm(page);
  await pauseMining();
  await submitMint(page);
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);

  await fillAmount(page, SWAP_AMOUNT_DISPLAY);
  const inProgress = page.getByRole("button", { name: "Swap in progress" });
  await expect(inProgress).toBeDisabled();
  await expect(page.getByRole("button", { name: /^swap$/i })).toBeHidden();
  await expect(counter(page, 1)).toBeVisible();

  await mineBlock();
  await expect(anyCounter(page)).toBeHidden({ timeout: CHAIN_TIMEOUT });
  await expect(inProgress).toBeHidden();
  expect(walletTxHashes).toHaveLength(1);
  expect(await readBalance(usdc.address)).toBe(usdcBefore - SWAP_AMOUNT);
});

test("a mint and stake continues to the stake with the drawer closed", async function ({
  page,
  walletTxHashes,
}) {
  await approveGateway(usdc.address);
  const sharesBefore = await readBalance(sVusdAddress);
  await openMintForm(page);
  await fillAmount(page, SWAP_AMOUNT_DISPLAY);
  const stakeSwitch = page.getByRole("switch", { name: "Stake after swap" });
  await expect(stakeSwitch).toBeVisible({ timeout: 20_000 });
  await stakeSwitch.click();
  await pauseMining();
  await page.getByRole("button", { name: /swap and stake/i }).click();
  await waitForSent(walletTxHashes, 1);
  await closeDrawer(page);
  await resumeMining();

  await expect(page.getByText("Stake deposit confirmed")).toBeVisible({
    timeout: 60_000,
  });
  await expect(anyCounter(page)).toBeHidden();
  await waitForBalance({
    client: publicClient,
    token: sVusdAddress,
  }).toBeGreaterThan(sharesBefore);
});
