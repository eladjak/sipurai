import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nContext, LANGUAGES } from "@/components/i18n/i18nProvider";
import PrintPreferences from "./PrintPreferences";

afterEach(cleanup);
const t = key => key.split(".").reduce((item, part) => item?.[part], LANGUAGES.hebrew.translations);
function Fixture({ allowUpgradedPaper = true }) {
  const [value, onChange] = useState({ version: 1, paper: "premium", cover: "hardcover" });
  return <I18nContext.Provider value={{ t, language: "hebrew", direction: "rtl" }}>
    <PrintPreferences compact isRTL value={value} onChange={onChange} allowUpgradedPaper={allowUpgradedPaper} />
  </I18nContext.Provider>;
}
it("lets a legacy selection be explicitly replaced and hides the unavailable hardcover input", () => {
  render(<Fixture />);
  fireEvent.click(screen.getByText("מכינים גם מהדורה מודפסת?"));
  expect(screen.queryByRole("radio", { name: /כריכה קשה/ })).toBeNull();
  expect(screen.getByText(/הבחירה הקודמת בכריכה קשה/)).toBeTruthy();
  expect(screen.getByText(/הבחירה הקודמת בנייר משודרג/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText(/כרומו מט 130 גרם/));
  expect(screen.getByLabelText(/כרומו מט 130 גרם/).checked).toBe(true);
  fireEvent.click(screen.getByLabelText(/כריכה רכה/));
  expect(screen.getByLabelText(/כריכה רכה/).checked).toBe(true);
  expect(screen.queryByText(/הבחירה הקודמת בכריכה קשה/)).toBeNull();
});
it("respects the subscriber restriction for both upgraded stocks", () => {
  render(<Fixture allowUpgradedPaper={false} />);
  fireEvent.click(screen.getByText("מכינים גם מהדורה מודפסת?"));
  expect(screen.getByLabelText(/כרומו מט 130 גרם/).disabled).toBe(true);
  expect(screen.getByLabelText(/כרומו מט 170 גרם/).disabled).toBe(true);
});


it("shows hardcover as unavailable even with an existing softcover choice", () => {
  render(<I18nContext.Provider value={{ t, language: "hebrew", direction: "rtl" }}>
    <PrintPreferences isRTL value={{ version: 1, paper: "standard", cover: "softcover" }} onChange={() => {}} />
  </I18nContext.Provider>);
  expect(screen.getByLabelText(/כריכה רכה/).checked).toBe(true);
  expect(screen.getByText("כריכה קשה")).toBeTruthy();
  expect(screen.getByText(/בקרוב לעותק יחיד/)).toBeTruthy();
});
