import { describe, expect, it } from "vitest";
import { readMenuRows } from "./import";
import { looksVeg, openFile, SAMPLE } from "./rows";

const file = (...lines) => lines.join("\n");
const price = (cell) => readMenuRows(`Name\tPrice\nLatte\t${cell}`);

describe("reading a menu from a spreadsheet", () => {
  it("understands quotes, line breaks in a cell and other words for the columns", () => {
    const { rows, problems } = readMenuRows(file('\uFEFFItem Name,Section,MRP (INR),Details,Veg/Non-Veg', '"Chai, ""masala""",Tea,"₹1,120","Two', 'lines",Veg', "", "Chicken Roll,Food,245.00,,NV"));
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      { row: 2, name: 'Chai, "masala"', category: "Tea", price: 1120, desc: "Two\nlines", veg: true },
      { row: 4, name: "Chicken Roll", category: "Food", price: 245, veg: false }, // the empty row 3 counts, as it does in a spreadsheet
    ]);
  });
  it("reads semicolons, pasted cells and an inch mark inside a name", () => {
    expect(readMenuRows("Name;Price\r\nTea;40").rows).toMatchObject([{ name: "Tea", category: "Menu", price: 40 }]);
    expect(readMenuRows('Name\tPrice\n10" Pizza\t399').rows).toMatchObject([{ name: '10" Pizza', price: 399 }]);
  });
  it("says where a quotation mark was left open instead of losing the rest", () => {
    expect(readMenuRows(file("Name,Price", "Tea,40", '"Latte,245', "Chai,50"))).toEqual({ rows: [], problems: [{ row: 0, text: "A quotation mark in row 3 never closes. Fix that row and try again." }] });
  });
  it("takes prices the way people write them, in whole rupees", () => {
    for (const cell of ["245", "₹ 245", "Rs. 245", "245/-", "245.00", "INR 245"]) expect(price(cell).rows[0]?.price, cell).toBe(245);
    for (const cell of ["", "0", "-5", "245.50", "free", "2000000", "1e3"]) expect(price(cell).rows, cell).toEqual([]);
  });
  it("gives every problem its row and keeps the good rows", () => {
    const { rows, problems } = readMenuRows(file("Name,Category,Price,Veg,Photo,Calories", "Latte,Hot,245,,,190 kcal", ",Hot,10,,,", " LATTE ,hot,250,,,", "Tea,Hot,40,maybe,http://x.in/a.jpg,lots", "Latte,Cold,260,,,"));
    expect(rows.map((r) => [r.row, r.name, r.category])).toEqual([[2, "Latte", "Hot"], [6, "Latte", "Cold"]]);
    expect(rows[0]).toEqual({ row: 2, name: "Latte", category: "Hot", price: 245, kcal: 190 }); // nothing about what the file leaves open
    expect(problems.map((p) => p.row)).toEqual([3, 4, 5]);
    expect(problems[1].text).toBe("This is the same item as row 2.");
    expect(problems[2].text).toMatch(/veg or non-veg.*https:\/\/.*Calories/);
  });
  it("follows the owner's choice of columns over its own guess", () => {
    const csv = file("Name,Old name,Price,New price", "Latte,Coffee,200,245");
    expect(readMenuRows(csv).rows[0]).toMatchObject({ name: "Latte", price: 200 });
    expect(readMenuRows(csv, { name: 1, price: 3 }).rows[0]).toMatchObject({ name: "Coffee", price: 245 });
    expect(readMenuRows(csv, { price: null }).problems).toEqual([{ row: 0, text: "Choose the column with the price." }]);
    expect(readMenuRows(csv, { price: 99 }).rows).toEqual([]);
  });
  it("refuses a file that is empty or too long", () => {
    expect(readMenuRows("").problems[0].row).toBe(0);
    expect(readMenuRows("Name,Price").problems[0].text).toMatch(/at least one item/);
    expect(readMenuRows(file("Name,Price", ...Array.from({ length: 501 }, (_, i) => `Tea ${i},40`))).problems[0].text).toMatch(/501 items.*500/);
    expect(openFile("x".repeat(500_001)).problem).toMatch(/too big/);
  });
  it("offers an example that imports without a single problem", () => {
    const { rows, problems } = readMenuRows(SAMPLE);
    expect([rows.length, problems]).toEqual([3, []]);
  });
  it("only calls a new item vegetarian when its own words don't say otherwise", () => {
    expect(["Chicken Sandwich", "Egg Puff", "Prawn Roll", "Ham Toast"].map((name) => looksVeg({ name }))).toEqual([false, false, false, false]);
    expect(["Eggless Brownie", "Hamper Cookies", "Latte"].map((name) => looksVeg({ name }))).toEqual([true, true, true]);
  });
});
