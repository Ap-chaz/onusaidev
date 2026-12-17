import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Markdown } from "@/components/tutor";

const table = [
  "| Element | Application |",
  "| --- | --- |",
  "| Application | • An offeror says, “I’ll sell.” <br>• The offeree says, “I accept.” <br/>• Silence is not acceptance. <BR />• A third person has no authority. |",
].join("\n");

describe("Markdown table cells", () => {
  it("renders <br> variants as line breaks, never as literal text", () => {
    const { container } = render(<Markdown text={table} />);
    expect(container.textContent).not.toMatch(/<\s*br/i);
    const cell = container.querySelectorAll("tbody td")[1] as HTMLElement;
    expect(cell.querySelectorAll("br")).toHaveLength(3);
    expect(cell.textContent).toContain("The offeree says");
    expect(screen.getByText(/Silence is not acceptance/)).toBeInTheDocument();
  });

  it("keeps bold and italic formatting on either side of a break", () => {
    const { container } = render(
      <Markdown text={"| A | B |\n| --- | --- |\n| x | **Rule:** one<br>*Application:* two |"} />,
    );
    expect(container.querySelector("td strong")?.textContent).toBe("Rule:");
    expect(container.querySelector("td em")?.textContent).toBe("Application:");
    expect(container.querySelectorAll("td br")).toHaveLength(1);
  });

  it("also handles <br> outside tables", () => {
    const { container } = render(<Markdown text={"First line<br>Second line"} />);
    expect(container.textContent).not.toContain("<br");
    expect(container.querySelectorAll("br")).toHaveLength(1);
  });

  it("renders spaceless asterisk bullets cleanly without breaking italic paragraphs", () => {
    const sample = [
      "*Facts* – After the 2018 Handshake, the BBI Bill proposed 74 amendments.",
      "*The Bill was promoted as a popular initiative under Article 257.",
      "*Petitioners challenged the Bill on two grounds:",
    ].join("\n");
    const { container } = render(<Markdown text={sample} />);
    expect(container.querySelector("p em")?.textContent).toBe("Facts");
    const items = [...container.querySelectorAll("ul li")].map((el) => el.textContent);
    expect(items).toEqual([
      "The Bill was promoted as a popular initiative under Article 257.",
      "Petitioners challenged the Bill on two grounds:",
    ]);
    expect(container.textContent).not.toContain("*The Bill");
    expect(container.textContent).not.toContain("*Petitioners");
  });
});
