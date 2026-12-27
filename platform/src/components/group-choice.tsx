// Who to add to a group chat: people by name, or a whole class or office at once.
import { PeoplePicker } from "@/components/messages";
import type { Contact, Group } from "@/lib/messages";

export function GroupChoice({ contacts, groups }: { contacts: Contact[]; groups: Group[] }) {
  return (
    <>
      <fieldset className="stack">
        <legend>People</legend>
        <PeoplePicker contacts={contacts} initial={[]} />
      </fieldset>
      <details>
        <summary>Add a whole class or group of staff</summary>
        <div className="group-grid" style={{ marginTop: 10 }}>
          {groups.map((g) => (
            <label className="check group-option" key={g.key}>
              <input type="checkbox" name="group" value={g.key} disabled={g.count === 0} />
              <span>{g.label} <small className="muted">({g.count} {g.count === 1 ? "person" : "people"})</small></span>
            </label>
          ))}
        </div>
      </details>
    </>
  );
}
