"use client";

// Marks everyone who has no mark yet as present, so only the absent need a tap.
export function AllPresent() {
  return (
    <button type="button" className="btn ghost sm" onClick={(e) => {
      for (const row of e.currentTarget.form?.querySelectorAll("fieldset") ?? []) {
        if (!row.querySelector("input:checked")) row.querySelector<HTMLInputElement>('input[value="PRESENT"]')!.checked = true;
      }
    }}>Mark the rest present</button>
  );
}
