/** Screen S1 (T8.6). The signing program is played by an object; its own tests are desk.test.mjs. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { DeskError, httpDesk, type Desk, type LotToday, type Review, type Status } from "../api.js";

const GRAM = 10n ** 18n;
const FINE = ((9999n * GRAM) / 10n).toString();
const LOT: LotToday = {
  asset: "gold-lot-002",
  state: 2,
  now: 1_800_000_000,
  check: "IN_STEP",
  nextSeq: 14,
  chainSeq: 13,
  open: [],
  last: { seq: 13, fine: FINE, valuationTs: 1_799_990_000 },
  posted: true,
  validUntil: 1_800_076_400,
};
const KEY = {
  hash: `0x${"ab".repeat(32)}`,
  registered: `0x${"ab".repeat(32)}`,
  isRegistered: true,
};
const REVIEW: Review = {
  id: "r1",
  asset: LOT.asset,
  seq: 14,
  fine: FINE,
  valuationTs: 1_800_000_000,
  bars: 1,
};

let status: Status;
let desk: { [K in keyof Desk]: ReturnType<typeof vi.fn> };

beforeEach(() => {
  window.location.hash = "";
  status = { chainId: 31337, key: KEY, lots: [LOT] };
  desk = {
    status: vi.fn(async () => status),
    createKey: vi.fn(async () => {
      status = { ...status, key: { hash: KEY.hash, isRegistered: false } };
    }),
    registerKey: vi.fn(async () => {
      status = { ...status, key: KEY };
    }),
    addLot: vi.fn(),
    total: vi.fn(async () => ({ fine: FINE })),
    review: vi.fn(async () => REVIEW),
    sign: vi.fn(async () => ({
      signed: true,
      slip: { asset: LOT.asset, seq: 14, name: "gold-lot-002.seq14.att.json", text: "{}" },
    })),
    cancel: vi.fn(),
    acknowledge: vi.fn(async () => {
      status = { ...status, lots: [LOT] };
    }),
    book: vi.fn(async () => ({ asset: LOT.asset, slips: [] })),
    slipFile: vi.fn(),
  };
});
afterEach(cleanup);

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function open(page = "") {
  window.location.hash = page;
  render(<App open={() => desk as unknown as Desk} />);
  type("Code", "abcd-2345");
  press("Open the desk");
  await waitFor(() => expect(screen.queryByLabelText("Code")).toBeNull());
}

async function weigh() {
  await open("#weigh");
  type("Serial number", "QX-771203");
  type("Refiner", "Some Refiner");
  type("Gross weight in grams", "1000");
  type("Fineness", "999.9");
  type("Scale", "Bench scale 4");
  type("Last calibrated", "2026-11-02");
}

it("asks for the code of the signing program before anything else", async () => {
  desk.status.mockRejectedValueOnce(new DeskError("That is not the code.", undefined, 401));
  render(<App open={() => desk as unknown as Desk} />);
  expect(screen.getByText(/simulated custodian/i)).toBeTruthy();
  type("Code", "nope");
  press("Open the desk");
  expect(await screen.findByText("That is not the code.")).toBeTruthy();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("today shows each lot, its last slip and until when it counts", async () => {
  await open();
  expect(await screen.findByRole("heading", { name: "gold-lot-002" })).toBeTruthy();
  expect(screen.getByText(/PRACTICE COPY/)).toBeTruthy();
  expect(screen.getByText("Slip 13, 999.9 g")).toBeTruthy();
  expect(screen.getByText("16 January 2027, 05:13 UTC")).toBeTruthy();
});

it("names the public test network when the desk is for it", async () => {
  status = { ...status, chainId: 421614 };
  await open();
  expect(await screen.findByText(/PUBLIC TEST NETWORK, Arbitrum Sepolia/)).toBeTruthy();
});

it("the fine weight and the slip number appear by themselves and cannot be typed", async () => {
  await weigh();
  expect(await screen.findByText("999.9 g")).toBeTruthy();
  expect(screen.getByText("14")).toBeTruthy();
  for (const box of screen.getAllByRole("textbox")) {
    const label = (box as HTMLInputElement).labels![0]!.textContent;
    expect(label).not.toMatch(/fine weight|slip/i);
  }
});

it("review shows one plain sentence; going back signs nothing", async () => {
  await weigh();
  press("Review the slip");
  expect(
    await screen.findByText(
      "I confirm 999.9 fine grams in lot gold-lot-002, slip 14, weighed 15 January 2027, 08:00 UTC.",
    ),
  ).toBeTruthy();
  expect(screen.getByText(/not in version 1/i)).toBeTruthy();
  expect(screen.getByText(/no independent accountant/i)).toBeTruthy();
  press("Go back and change");
  expect((screen.getByLabelText("Gross weight in grams") as HTMLInputElement).value).toBe("1000");
  expect(desk.sign).not.toHaveBeenCalled();
});

it("signs what was reviewed, then hands over a file and says who posts it", async () => {
  await weigh();
  press("Review the slip");
  await screen.findByRole("button", { name: "Sign slip" });
  press("Sign slip");
  expect(await screen.findByRole("heading", { name: "Slip 14 is signed" })).toBeTruthy();
  expect(desk.sign).toHaveBeenCalledWith("r1");
  expect(screen.getByText(/the submitter/i)).toBeTruthy();

  const made = vi.fn(() => "blob:x");
  Object.assign(URL, { createObjectURL: made, revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  press("Save the slip file");
  expect(made).toHaveBeenCalledOnce();
  expect(click).toHaveBeenCalledOnce();
});

it("asks again with the new number when another window took the first (AC-T8.6-3)", async () => {
  desk.sign.mockResolvedValueOnce({ signed: false, review: { ...REVIEW, id: "r2", seq: 15 } });
  await weigh();
  press("Review the slip");
  await screen.findByRole("button", { name: "Sign slip" });
  press("Sign slip");
  expect(await screen.findByText(/slip 15, weighed/)).toBeTruthy();
  expect(screen.getByText(/Slip 14 was taken/)).toBeTruthy();
  press("Sign slip");
  await waitFor(() => expect(desk.sign).toHaveBeenLastCalledWith("r2"));
});

it("a changed weight asks for the reason and keeps what was typed (AC-T8.6-2)", async () => {
  desk.review.mockRejectedValueOnce(
    new DeskError("The weight is not the one on slip 13. Write the reason first.", "ReasonMissing"),
  );
  await weigh();
  expect(screen.queryByLabelText(/Reason/)).toBeNull();
  press("Review the slip");
  expect(await screen.findByText(/Write the reason first/)).toBeTruthy();
  type(/Reason/, "One bar taken out");
  press("Review the slip");
  await waitFor(() => expect(desk.review.mock.lastCall![0].reason).toBe("One bar taken out"));
});

it("more bars can be added and removed, and a lot can be empty", async () => {
  await weigh();
  press("Add a bar");
  expect(screen.getAllByLabelText("Serial number")).toHaveLength(2);
  press("Remove bar 2");
  press("Remove bar 1");
  expect(screen.getByText(/The lot is empty/)).toBeTruthy();
  type(/Reason/, "All gold was collected");
  press("Review the slip");
  await waitFor(() => expect(desk.review.mock.lastCall![0].bars).toEqual([]));
});

it("an alarm covers everything until it is acknowledged with a reason (AC-T8.6-5)", async () => {
  status = {
    ...status,
    lots: [
      {
        ...LOT,
        check: "VOID_SLIP_ON_CHAIN",
        alarm: { seq: 13, cancelled: FINE, onChain: FINE },
      },
    ],
  };
  await open("#weigh");
  expect(
    await screen.findByRole("heading", { name: /cancelled slip is on the chain/i }),
  ).toBeTruthy();
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByLabelText("Serial number")).toBeNull();
  expect(button("I have looked at this").disabled).toBe(true);
  type("What happened", "Told the submitter");
  press("I have looked at this");
  press("Write it in the slip book");
  await waitFor(() =>
    expect(desk.acknowledge).toHaveBeenCalledWith("gold-lot-002", 13, "Told the submitter"),
  );
  expect(await screen.findByLabelText("Serial number")).toBeTruthy();
});

it.each(["KEY_INCIDENT", "BOOK_BEHIND_CHAIN", "BookIntegrityError"])(
  "%s stops the desk and offers no way to sign",
  async (check) => {
    status = { ...status, lots: [{ asset: LOT.asset, state: 2, check, open: [] }] };
    await open("#weigh");
    expect(await screen.findByText(/Sign nothing/)).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  },
);

it("a slip that is not on chain can be saved again or cancelled with a reason", async () => {
  status = { ...status, lots: [{ ...LOT, check: "UNPOSTED_SLIP", open: [14], posted: false }] };
  await open();
  expect(await screen.findByText(/Slip 14 is not on the chain yet/)).toBeTruthy();
  press("Cancel slip 14");
  expect(button("Cancel it now").disabled).toBe(true);
  type("Why", "Wrong bar weighed");
  press("Cancel it now");
  await waitFor(() =>
    expect(desk.cancel).toHaveBeenCalledWith("gold-lot-002", 14, "Wrong bar weighed"),
  );
});

it("first use: creates the key after a preview, then registers its public half", async () => {
  status = { chainId: 421614, lots: [] };
  await open();
  expect(await screen.findByRole("heading", { name: "Create the signing key" })).toBeTruthy();
  press("Create the key");
  press("Go back");
  expect(desk.createKey).not.toHaveBeenCalled();
  press("Create the key");
  press("Create it now");
  expect(await screen.findByRole("heading", { name: "Register the public half" })).toBeTruthy();
  press("Register it");
  press("Register it now");
  expect(await screen.findByRole("heading", { name: "The key is registered" })).toBeTruthy();
  expect(desk.registerKey).toHaveBeenCalledWith(undefined);
});

it("replacing a registered key names the old one and its effect", async () => {
  const old = `0x${"cd".repeat(32)}`;
  status = { ...status, key: { hash: KEY.hash, registered: old, isRegistered: false } };
  await open("#key");
  press("Register it");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/slips signed with the old key/i)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Register it now" }));
  await waitFor(() => expect(desk.registerKey).toHaveBeenCalledWith(old));
});

it("the slip book lists every slip with its mark in words", async () => {
  const slip = { fine: FINE, valuationTs: 1_799_990_000 };
  desk.book.mockResolvedValue({
    asset: LOT.asset,
    slips: [
      { ...slip, seq: 4, status: "signed", mark: "different" },
      { ...slip, seq: 3, status: "signed", mark: "absent" },
      { ...slip, seq: 2, status: "void", mark: "absent", reason: "Weighed again" },
      { ...slip, seq: 1, status: "signed", mark: "match" },
    ],
  });
  await open("#book");
  const rows = (await screen.findAllByRole("row")).slice(1).map((r) => r.textContent);
  expect(rows[0]).toMatch(/DIFFERENT on the chain/);
  expect(rows[1]).toMatch(/Not on the chain/);
  expect(rows[2]).toMatch(/Cancelled.*Weighed again/);
  expect(rows[3]).toMatch(/Same on the chain/);
});

it("a program that was closed is said plainly, and nothing is claimed about the slip", async () => {
  desk.sign.mockRejectedValueOnce(new DeskError("The signing program does not answer."));
  await weigh();
  press("Review the slip");
  await screen.findByRole("button", { name: "Sign slip" });
  press("Sign slip");
  expect(await screen.findByText(/does not answer/)).toBeTruthy();
});

it("sends the code as a header to its own address only", async () => {
  const fetched = vi.fn(async () => new Response(JSON.stringify(status)));
  vi.stubGlobal("fetch", fetched);
  await httpDesk("ABCD-2345").status();
  expect(fetched).toHaveBeenCalledWith(
    "/api/status",
    expect.objectContaining({ headers: expect.objectContaining({ "x-desk-code": "ABCD-2345" }) }),
  );
  fetched.mockRejectedValueOnce(new TypeError("failed"));
  await expect(httpDesk("x").status()).rejects.toThrow(/signing program does not answer/);
  vi.unstubAllGlobals();
});

it("AC-T6.4-2: the page keeps nothing in the browser and names no other host", () => {
  const src = join(process.cwd(), "src");
  const all = readdirSync(src)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => readFileSync(join(src, f), "utf8"))
    .join("\n");
  expect(all).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|https?:\/\//);
  expect(all).not.toMatch(/private ?key/i);
});
